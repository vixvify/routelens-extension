import { lstat } from 'node:fs/promises';
import { nextConfigNames } from '../discovery/discover.js';
import {
  isMissing,
  readProjectFile,
  resolveProjectFile,
  sourceAt,
} from '../filesystem.js';
import { scanProject } from '../scanner/scan.js';
import { httpMethods } from '../types/model.js';
import type {
  Analysis,
  Diagnostic,
  MetadataField,
  Method,
  Observation,
  Project,
  Route,
} from '../types/model.js';
import { inspectPageExtensions } from './config.js';
import { inspectExports, isPotentialHandler } from './exports.js';
import { inspectMetadata } from './metadata.js';
import { observeRendering } from './observations.js';
import { location, parseSource } from './syntax.js';

interface FileAnalysis {
  fingerprint: string;
  metadata: MetadataField[];
  methods: Method[];
  observations: Observation[];
  uncertain: Diagnostic[];
}

const maxSourceBytes = 1024 * 1024;

export class ProjectAnalyzer {
  private cache = new Map<string, FileAnalysis>();
  private revision = 0;

  async analyze(project: Project, signal?: AbortSignal): Promise<Analysis> {
    const revision = ++this.revision;
    const config = await inspectPageExtensions(project, signal);
    const analysis = await scanProject(project, signal, config.extensions);
    if (config.diagnostic) analysis.diagnostics.push(config.diagnostic);
    const next = new Map<string, FileAnalysis>();
    const handlers = new Map(
      analysis.routes
        .filter((route) => route.kind === 'handler')
        .map((route) => [route.source.path, route]),
    );
    const relevant = new Set(
      analysis.files
        .filter((file) =>
          ['page', 'layout', 'template', 'route'].includes(file.kind),
        )
        .map((file) => file.source.path),
    );

    for (const path of relevant) {
      signal?.throwIfAborted();
      const handler = handlers.get(path);
      const key = `${project.root}\0${path}`;
      const parsed = await this.analyzeFile(
        project.root,
        path,
        this.cache.get(key),
        signal,
      );
      if (!parsed) {
        if (handler) {
          handler.methodAnalysis = 'partial';
          analysis.diagnostics.push({
            code: 'unreadable-handler',
            severity: 'warning',
            message:
              'HTTP exports could not be inspected. Check the file type, file size and read access.',
            evidence: path,
            source: sourceAt(path),
            routeIds: [handler.id],
          });
        }
        continue;
      }
      next.set(key, parsed);
      analysis.observations.push(...parsed.observations);
      analysis.metadata.push(...parsed.metadata);
      if (handler) this.applyMethods(handler, parsed, analysis.diagnostics);
    }
    signal?.throwIfAborted();
    if (revision === this.revision) this.cache = next;
    return analysis;
  }

  private async analyzeFile(
    root: string,
    path: string,
    cached: FileAnalysis | undefined,
    signal?: AbortSignal,
  ): Promise<FileAnalysis | null> {
    if (!/\.[jt]sx?$/iu.test(path)) return null;
    try {
      const absolute = await resolveProjectFile(root, path);
      if (!absolute) return null;
      const stat = await lstat(absolute);
      if (!stat.isFile() || stat.size > maxSourceBytes) return null;
      const fingerprint = `${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
      if (cached?.fingerprint === fingerprint) return cached;
      const text = await readProjectFile(root, path, maxSourceBytes, signal);
      if (text === null) return null;
      const source = parseSource(path, text);
      const exported = inspectExports(source);
      const observations = observeRendering(source, exported.values);
      const methods: Method[] = [];
      const uncertain: Diagnostic[] = [];
      if (exported.wildcard) {
        uncertain.push({
          code: 'wildcard-handler-export',
          severity: 'info',
          message:
            'Wildcard exports can contain additional HTTP methods. Declare or name the methods in this file to inspect them.',
          evidence: 'export *',
          source: location(source, exported.wildcard),
        });
      }
      for (const method of httpMethods) {
        const candidates = exported.values.filter(
          (value) => value.name === method,
        );
        const entry = candidates.find(
          (value) => value.declaration && isPotentialHandler(value.declaration),
        );
        if (entry) {
          methods.push({ name: method, source: location(source, entry.node) });
        } else if (candidates[0]) {
          uncertain.push({
            code: 'unresolved-handler-export',
            severity: 'warning',
            message: `RouteLens could not resolve a local ${method} handler declaration.`,
            evidence: `Named ${method} export`,
            source: location(source, candidates[0].node),
          });
        }
      }
      const metadata = /(^|\/)(layout|page)\./u.test(path)
        ? inspectMetadata(source, exported.values)
        : [];
      return { fingerprint, methods, observations, uncertain, metadata };
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (isMissing(error) || code === 'EACCES' || code === 'EPERM')
        return null;
      throw error;
    }
  }

  private applyMethods(
    route: Route,
    parsed: FileAnalysis,
    diagnostics: Diagnostic[],
  ): void {
    route.methods = parsed.methods;
    route.methodAnalysis = parsed.uncertain.length ? 'partial' : 'complete';
    diagnostics.push(
      ...parsed.uncertain.map((item) => ({ ...item, routeIds: [route.id] })),
    );
    if (!parsed.methods.length && !parsed.uncertain.length) {
      diagnostics.push({
        code: 'no-http-methods',
        severity: 'warning',
        message:
          'This route file has no recognized HTTP method exports. Export at least one supported method.',
        evidence: httpMethods.join(', '),
        source: route.source,
        routeIds: [route.id],
      });
    }
  }
}

export function isAnalysisFile(name: string): boolean {
  return (
    nextConfigNames.some((config) => config === name) ||
    name === 'package.json' ||
    /^(?:page|layout|template|loading|error|global-error|not-found|default|route)\./u.test(
      name,
    )
  );
}
