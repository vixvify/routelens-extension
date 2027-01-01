import { lstat, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { detectConflicts } from '../diagnostics/conflicts.js';
import { isMissing, readDirectory, sourceAt } from '../filesystem.js';
import { projectSegments } from '../routing/pattern.js';
import { specialFileKinds } from '../types/model.js';
import type {
  Analysis,
  Diagnostic,
  Project,
  Route,
  SourceLocation,
  SpecialFile,
  SpecialFileKind,
} from '../types/model.js';

const conventionalFiles = new Set<string>(specialFileKinds);
export const defaultExtensions = ['tsx', 'ts', 'jsx', 'js'] as const;

interface Branch {
  segments: string[];
  layouts: SourceLocation[];
  specialFiles: SpecialFile[];
}

export async function scanProject(
  project: Project,
  signal?: AbortSignal,
  extensions: readonly string[] = defaultExtensions,
): Promise<Analysis> {
  const { appDir, name } = project;
  if (!appDir)
    throw new Error('This Next.js project has no App Router directory.');
  const analysis: Analysis = {
    project: { name, appDir },
    routes: [],
    files: [],
    diagnostics: [],
    observations: [],
    metadata: [],
    slots: [],
  };
  const root = await realpath(project.root);
  let appPath = root;
  for (const part of appDir.split('/')) {
    appPath = join(appPath, part);
    const info = await lstat(appPath).catch((error: unknown) => {
      if (isMissing(error)) return null;
      throw error;
    });
    if (!info?.isDirectory()) return analysis;
  }

  const pending: Branch[] = [{ segments: [], layouts: [], specialFiles: [] }];
  while (pending.length) {
    signal?.throwIfAborted();
    const { segments, layouts, specialFiles } = pending.pop()!;
    const directory = [appDir, ...segments].join('/');
    const entries = await readDirectory(
      join(appPath, ...segments),
      signal,
    ).catch((error: unknown) => {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code !== 'EACCES' && code !== 'EPERM') throw error;
      analysis.diagnostics.push({
        code: 'unreadable-directory',
        severity: 'warning',
        message: 'RouteLens could not scan this directory.',
        evidence: directory,
        source: sourceAt(directory),
      });
      return [];
    });
    const candidates = new Map<SpecialFileKind, SpecialFile[]>();
    const children: string[] = [];
    for (const entry of entries) {
      if (
        entry.isDirectory() &&
        !/^[_.]/u.test(entry.name) &&
        entry.name !== 'node_modules'
      ) {
        children.push(entry.name);
      }
      if (!entry.isFile()) continue;
      const dot = entry.name.indexOf('.');
      const kind = entry.name.slice(0, dot) as SpecialFileKind;
      if (
        dot < 0 ||
        !conventionalFiles.has(kind) ||
        !extensions.includes(entry.name.slice(dot + 1))
      )
        continue;
      const file: SpecialFile = {
        kind,
        source: sourceAt(`${directory}/${entry.name}`),
      };
      analysis.files.push(file);
      const namedFiles = candidates.get(kind) ?? [];
      namedFiles.push(file);
      candidates.set(kind, namedFiles);
    }
    const ownFiles: SpecialFile[] = [];
    for (const [kind, [first, ...rest]] of candidates) {
      if (!first) continue;
      if (rest.length) {
        analysis.diagnostics.push({
          code: 'ambiguous-convention-file',
          severity: 'warning',
          message: `Multiple "${kind}" files were found in one segment. Keep a single convention file to resolve this branch.`,
          evidence: [first, ...rest].map((file) => file.source.path).join(', '),
          source: first.source,
        });
        continue;
      }
      ownFiles.push(first);
    }

    const layout = ownFiles.find((file) => file.kind === 'layout');
    if (segments.at(-1)?.startsWith('@')) {
      analysis.slots.push({
        directory,
        ownerDirectory: [appDir, ...segments.slice(0, -1)].join('/'),
        fallback: ownFiles.find((file) => file.kind === 'default')?.source,
      });
    }
    const chain = layout ? [...layouts, layout.source] : layouts;
    const pageFiles = [
      ...specialFiles,
      ...ownFiles.filter(
        (file) => file.kind !== 'page' && file.kind !== 'route',
      ),
    ];
    for (const file of ownFiles) {
      if (file.kind !== 'page' && file.kind !== 'route') continue;
      const kind = file.kind === 'page' ? 'page' : 'handler';
      const projection = projectSegments(segments);
      const route: Route = {
        id: file.source.path,
        kind,
        urlPattern:
          kind === 'handler' && projection.slots.length
            ? null
            : projection.urlPattern,
        directory,
        segments,
        groups: projection.groups,
        slots: projection.slots,
        interception: projection.interception,
        parameters: projection.parameters,
        source: file.source,
        layouts: kind === 'page' ? chain : [],
        specialFiles: kind === 'page' ? pageFiles : [],
        methods: [],
      };
      analysis.routes.push(route);
      analyzePattern(route, projection.invalid, analysis.diagnostics);
    }
    for (const name of children.reverse()) {
      pending.push({
        segments: [...segments, name],
        layouts: chain,
        specialFiles: pageFiles,
      });
    }
  }
  analysis.diagnostics.push(...detectConflicts(analysis.routes));
  return analysis;
}

function analyzePattern(
  route: Route,
  invalid: string | null,
  diagnostics: Diagnostic[],
): void {
  const report = (
    code: string,
    severity: Diagnostic['severity'],
    message: string,
    evidence: string,
  ) => {
    diagnostics.push({
      code,
      severity,
      message,
      evidence,
      source: route.source,
      routeIds: [route.id],
    });
  };
  if (route.interception) {
    report(
      'intercepting-route',
      'info',
      'Interception detected. Inspect the branch in the filesystem tree. Its target URL is unresolved.',
      route.interception,
    );
  } else if (invalid) {
    const uncertain = invalid.startsWith('Unrecognized');
    report(
      'invalid-pattern',
      uncertain ? 'warning' : 'error',
      invalid,
      route.directory,
    );
  }
  if (route.slots.length) {
    report(
      'parallel-route',
      'info',
      'Named slot detected. The displayed route and layouts describe filesystem structure. Slot composition and fallback behavior are unresolved.',
      route.slots.join(' → '),
    );
  }
}
