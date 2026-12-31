import { lstat, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import {
  isIgnoredDirectory,
  isMissing,
  readDirectory,
  readProjectFile,
  relativePath,
  resolveProjectFile,
} from '../filesystem.js';
import { inspectNavigationLinks } from '../parser/navigation-links.js';
import type { NavigationLink } from '../parser/navigation-links.js';
import { matchesRouteTemplate, RouteMatcher } from '../routing/match-url.js';
import type { Route } from '../types/model.js';

interface CachedFile {
  fingerprint: string;
  links: NavigationLink[];
}

export interface RouteLink extends NavigationLink {
  confidence: 'matched' | 'possible';
}

function unavailable(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return isMissing(error) || code === 'EACCES' || code === 'EPERM';
}

export async function* projectSources(
  root: string,
  excludedRoots: readonly string[],
  signal?: AbortSignal,
) {
  const excluded = new Set(
    excludedRoots.map((path) => relativePath(root, path)).filter(Boolean),
  );
  const pending = [''];
  while (pending.length) {
    signal?.throwIfAborted();
    const directory = pending.pop()!;
    const absolute = join(root, directory);
    let entries;
    try {
      if (relativePath(root, await realpath(absolute)) !== directory) continue;
      entries = await readDirectory(absolute, signal);
    } catch (error) {
      if (unavailable(error)) continue;
      throw error;
    }
    for (const entry of entries) {
      signal?.throwIfAborted();
      const path = directory ? `${directory}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (
          !isIgnoredDirectory(entry.name) &&
          !excluded.has(path) &&
          path !== 'public'
        )
          pending.push(path);
        continue;
      }
      if (
        !entry.isFile() ||
        entry.name.startsWith('.') ||
        !/\.(?:[jt]sx?|[cm][jt]s)$/iu.test(entry.name) ||
        /\.d\.[cm]?ts$/iu.test(entry.name)
      )
        continue;
      yield path;
    }
  }
}

export class RouteLinkIndex {
  private root?: string;
  private files = new Map<string, CachedFile>();
  private revision = 0;

  async find(options: {
    projectRoot: string;
    excludedRoots: readonly string[];
    route: Route;
    routes: readonly Route[];
    editedText?: (path: string) => string | undefined;
    signal?: AbortSignal;
  }): Promise<RouteLink[]> {
    const { projectRoot, excludedRoots, route, routes, signal } = options;
    const revision = ++this.revision;
    const root = await realpath(projectRoot);
    const previous =
      this.root === root ? this.files : new Map<string, CachedFile>();
    const next = new Map<string, CachedFile>();
    const matches = new RouteMatcher(routes);
    const literalConfidence = new Map<
      string,
      RouteLink['confidence'] | undefined
    >();
    const found: RouteLink[] = [];

    for await (const path of projectSources(root, excludedRoots, signal)) {
      const parsed = await readLinks(
        root,
        path,
        previous.get(path),
        signal,
        options.editedText,
      );
      if (!parsed) continue;
      if (parsed.fingerprint) next.set(path, parsed);
      for (const link of parsed.links) {
        if ('template' in link.target) {
          if (matchesRouteTemplate(route, link.target.template))
            found.push({ ...link, confidence: 'possible' });
          continue;
        }
        const { path: target } = link.target;
        if (!literalConfidence.has(target)) {
          const resolved = matches.match(target);
          const confidence = resolved.some((item) => item.route.id === route.id)
            ? resolved.length === 1
              ? 'matched'
              : 'possible'
            : undefined;
          literalConfidence.set(target, confidence);
        }
        const confidence = literalConfidence.get(target);
        if (confidence)
          found.push({
            ...link,
            confidence: link.uncertain ? 'possible' : confidence,
          });
      }
    }

    signal?.throwIfAborted();
    if (revision === this.revision) {
      this.root = root;
      this.files = next;
    }
    return found.sort(
      (a, b) =>
        Number(a.confidence !== 'matched') -
          Number(b.confidence !== 'matched') ||
        a.source.path.localeCompare(b.source.path) ||
        a.source.line - b.source.line ||
        a.source.column - b.source.column,
    );
  }
}

async function readLinks(
  root: string,
  path: string,
  cached: CachedFile | undefined,
  signal?: AbortSignal,
  editedText?: (path: string) => string | undefined,
): Promise<CachedFile | null> {
  const limit = 1024 * 1024;
  try {
    const absolute = await resolveProjectFile(root, path);
    if (!absolute) return null;
    const stat = await lstat(absolute);
    if (!stat.isFile() || stat.size > limit) return null;
    const dirty = editedText?.(path);
    if (dirty !== undefined)
      return Buffer.byteLength(dirty) <= limit
        ? { fingerprint: '', links: inspectNavigationLinks(path, dirty, true) }
        : null;
    const fingerprint = `${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
    if (fingerprint === cached?.fingerprint) return cached;
    const text = await readProjectFile(root, path, limit, signal);
    if (text === null) return null;
    return { fingerprint, links: inspectNavigationLinks(path, text, true) };
  } catch (error) {
    if (unavailable(error)) return null;
    throw error;
  }
}
