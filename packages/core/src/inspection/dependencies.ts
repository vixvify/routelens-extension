import { projectSources } from '../navigation/link-index.js';
import { inspectNavigationLinks } from '../parser/navigation-links.js';
import { RouteMatcher, matchesRouteTemplate } from '../routing/match-url.js';
import { posix } from 'node:path';
import ts from 'typescript';
import {
  isIgnoredDirectory,
  readProjectFile,
  relativePath,
  resolveProjectFile,
  sourceAt,
} from '../filesystem.js';
import { location, parseSource } from '../parser/syntax.js';
import type { Route, SourceLocation } from '../types/model.js';

export interface ModuleNode {
  source: SourceLocation;
  boundary: 'client' | 'server' | 'inherited' | 'shared' | 'plain';
  imports: { path: string; source: SourceLocation }[];
}

export interface Consumer {
  kind: 'Fetch' | 'Axios';
  source: SourceLocation;
  method: string | null;
  target: string;
  possible: boolean;
  pages: string[];
}
export interface Dependencies {
  consumers: Consumer[];
  modules: ModuleNode[];
  roots: string[];
  partial: boolean;
}

interface Options {
  route: Route;
  routes: readonly Route[];
  projectRoot: string;
  excludedRoots?: readonly string[];
  editedText?: (path: string) => string | undefined;
  signal?: AbortSignal;
}

const limit = 1024 * 1024;
const extensions = [
  '.tsx',
  '.ts',
  '.jsx',
  '.js',
  '.mjs',
  '.mts',
  '.cjs',
  '.cts',
];

const substitutes = new Map([
  ['.js', ['.ts', '.tsx']],
  ['.jsx', ['.tsx']],
  ['.mjs', ['.mts']],
  ['.cjs', ['.cts']],
]);

async function aliases(root: string, signal?: AbortSignal) {
  let baseUrl: string | undefined;
  const paths: { prefix: string; wildcard: boolean; targets: string[] }[] = [];
  for (const name of ['tsconfig.json', 'jsconfig.json']) {
    const text = await readProjectFile(root, name, limit, signal);
    if (!text) continue;
    const config = ts.parseConfigFileTextToJson(name, text).config
      ?.compilerOptions;
    if (typeof config?.baseUrl === 'string') baseUrl = config.baseUrl;
    for (const [key, targets] of Object.entries(config?.paths ?? {})) {
      const wildcard = key.endsWith('*');
      const prefix = wildcard ? key.slice(0, -1) : key;
      if (prefix.includes('*') || !Array.isArray(targets)) continue;
      paths.push({
        prefix,
        wildcard,
        targets: targets.filter(
          (t): t is string => typeof t === 'string' && !posix.isAbsolute(t),
        ),
      });
    }
    break;
  }
  paths.sort(
    (a, b) =>
      Number(a.wildcard) - Number(b.wildcard) ||
      b.prefix.length - a.prefix.length,
  );
  return (id: string) => {
    const mapping = paths.find((p) =>
      p.wildcard ? id.startsWith(p.prefix) : id === p.prefix,
    );
    const candidates =
      mapping?.targets.map((t) =>
        posix.join(
          baseUrl ?? '.',
          t.replace('*', () => id.slice(mapping.prefix.length)),
        ),
      ) ?? [];
    if (baseUrl !== undefined) candidates.push(posix.join(baseUrl, id));
    return { candidates, expected: !!mapping || id.startsWith('@/') };
  };
}

function importsOf(source: ts.SourceFile) {
  const specs: ts.StringLiteralLike[] = [];
  for (const node of source.statements) {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const named = clause?.namedBindings;
      if (
        clause?.isTypeOnly ||
        (!clause?.name &&
          named &&
          ts.isNamedImports(named) &&
          named.elements.length &&
          named.elements.every((item) => item.isTypeOnly))
      )
        continue;
    } else if (ts.isExportDeclaration(node)) {
      const named = node.exportClause;
      if (
        node.isTypeOnly ||
        (named &&
          ts.isNamedExports(named) &&
          named.elements.every((item) => item.isTypeOnly))
      )
        continue;
    } else continue;
    if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier))
      specs.push(node.moduleSpecifier);
  }
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteralLike(node.arguments[0])
    )
      specs.push(node.arguments[0]);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return specs;
}

function directive(source: ts.SourceFile) {
  for (const statement of source.statements) {
    if (
      !ts.isExpressionStatement(statement) ||
      !ts.isStringLiteral(statement.expression)
    )
      break;
    const text = statement.expression.text;
    if (text === 'use client' || text === 'use server')
      return {
        boundary:
          text === 'use client' ? ('client' as const) : ('server' as const),
        source: location(source, statement),
      };
  }
  return { boundary: 'plain' as const, source: sourceAt(source.fileName) };
}

// Build only the selected entry's local import graph. No module execution or package resolution.
export async function inspectDependencies(
  options: Options,
): Promise<Dependencies> {
  const { projectRoot: root, route, signal } = options;
  signal?.throwIfAborted();
  const mappings = await aliases(root, signal);
  const normalized = (path: string) =>
    process.platform === 'win32' ? path.toLowerCase() : path;
  const excluded = (options.excludedRoots ?? []).map((p) =>
    normalized(relativePath(root, p)),
  );
  const modules = new Map<string, ModuleNode>();
  const pages =
    route.kind === 'handler'
      ? options.routes.filter((r) => r.kind === 'page')
      : [route];
  const owners = new Map<string, string[]>();
  for (const page of pages)
    for (const file of [page.source, ...page.layouts]) {
      const ids = owners.get(file.path) ?? [];
      ids.push(page.id);
      owners.set(file.path, ids);
    }
  const roots = [...owners.keys()];
  const lookup = new RouteMatcher(options.routes);
  const consumers: Consumer[] = [];
  const queue = new Set(roots);
  const resolutions = new Map<string, string | null>();
  let partial = false;
  function allowed(file: string) {
    const path = normalized(file);
    return (
      !path.includes('\0') &&
      !path.startsWith('public/') &&
      !path.split('/').some(isIgnoredDirectory) &&
      !excluded.some((dir) => path === dir || path.startsWith(dir + '/')) &&
      !/\.d\.[cm]?ts$/u.test(path)
    );
  }
  async function resolve(path: string) {
    if (resolutions.has(path)) return resolutions.get(path);
    if (!allowed(path)) return null;
    const ext = posix.extname(path);

    const candidates = extensions.includes(ext)
      ? [
          ...(substitutes.get(ext) ?? []).map(
            (e) => path.slice(0, -ext.length) + e,
          ),
          path,
        ]
      : [
          ...extensions.map((e) => path + e),
          ...extensions.map((e) => path + '/index' + e),
        ];
    for (const candidate of candidates) {
      signal?.throwIfAborted();
      if (await resolveProjectFile(root, candidate)) {
        resolutions.set(path, candidate);
        return candidate;
      }
    }
    resolutions.set(path, null);
    return null;
  }
  // Process page entries first, then look for callers without an import path from a page.
  async function* sources() {
    yield* queue;
    if (route.kind === 'handler') {
      for await (const path of projectSources(
        root,
        options.excludedRoots ?? [],
        signal,
      )) {
        if (!queue.has(path)) yield path;
      }
    }
  }
  const clients = new Map<string, Map<string, string>>();
  const clientImports = new Map<string, Map<string, string>>();
  const requests = new Map<string, ReturnType<typeof inspectNavigationLinks>>();
  async function read(path: string) {
    const disk = await readProjectFile(root, path, limit, signal).catch(
      (error: unknown) => {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'EACCES' || code === 'EPERM') return null;
        throw error;
      },
    );
    if (disk === null) return null;
    const text = options.editedText?.(path) ?? disk;
    return Buffer.byteLength(text) > limit ? null : text;
  }
  let count = 0;
  for await (const path of sources()) {
    signal?.throwIfAborted();
    if (++count > 2000) {
      partial = true;
      break;
    }
    if (!allowed(path) || !extensions.includes(posix.extname(path))) {
      partial = true;
      continue;
    }
    const text = await read(path);
    if (text === null) {
      partial = true;
      continue;
    }
    const potentialClient =
      /\.\s*(get|post|put|delete|patch|options|head)\b/u.test(text);
    if (/fetch|axios/u.test(text)) {
      const exported = new Map<string, string>();
      requests.set(
        path,
        inspectNavigationLinks(path, text, false, { exports: exported }),
      );
      if (exported.size) clients.set(path, exported);
    }
    if (!queue.has(path) && !potentialClient) continue;
    const source = parseSource(path, text);
    const entry: ModuleNode = { ...directive(source), imports: [] };
    modules.set(path, entry);
    const imports = new Map<string, string>();
    for (const spec of importsOf(source)) {
      const id = spec.text;
      if (/\.(css|scss|sass|svg|png|jpe?g|webp|json)$/iu.test(id)) continue;
      const { candidates, expected } =
        id.startsWith('./') || id.startsWith('../')
          ? {
              candidates: [posix.join(posix.dirname(path), id)],
              expected: true,
            }
          : mappings(id);
      let child: string | null | undefined;
      for (const candidate of candidates) {
        child = await resolve(candidate);
        if (child) break;
      }
      if (!child) {
        partial ||= expected;
        continue;
      }
      if (!queue.has(child) && queue.size >= 2000) {
        partial = true;
        continue;
      }
      if (queue.has(path)) queue.add(child);
      if (potentialClient) imports.set(id, child);
      entry.imports.push({ path: child, source: location(source, spec) });
    }
    if (imports.size) clientImports.set(path, imports);
  }
  // Revisit only HTTP method calls with a directly imported Axios instance.
  for (const [path, imports] of clientImports) {
    const resolved = new Map<string, Map<string, string>>();
    for (const [id, file] of imports) {
      const client = clients.get(file);
      if (client) resolved.set(id, client);
    }
    if (!resolved.size) continue;
    const text = await read(path);
    if (text === null) {
      partial = true;
      continue;
    }
    requests.set(
      path,
      inspectNavigationLinks(path, text, false, { imports: resolved }),
    );
  }
  for (const links of requests.values()) {
    for (const link of links) {
      if (link.kind !== 'Fetch' && link.kind !== 'Axios') continue;
      const { target } = link;
      let possible = !!link.uncertain || 'template' in target || !link.method;
      if (route.kind === 'handler') {
        if ('template' in target) {
          if (!matchesRouteTemplate(route, target.template)) continue;
        } else {
          const matches = lookup.match(target.path);
          if (!matches.some((m) => m.route.id === route.id)) continue;
          possible ||= matches.length !== 1;
        }
      }
      consumers.push({
        kind: link.kind,
        method: link.method ?? null,
        source: link.source,
        possible,
        target: 'path' in target ? target.path : target.label,
        pages: [],
      });
    }
  }

  for (const entry of modules.values())
    entry.imports = entry.imports.filter((i) => modules.has(i.path));
  if (route.kind === 'handler') {
    const parents = new Map<string, string[]>();
    for (const [file, node] of modules)
      for (const edge of node.imports) {
        const paths = parents.get(edge.path) ?? [];
        paths.push(file);
        parents.set(edge.path, paths);
      }
    const cache = new Map<string, string[]>();
    for (const request of consumers) {
      const path = request.source.path;
      let callers = cache.get(path);
      if (!callers) {
        const pending = new Set([path]);
        const ids = new Set<string>();
        for (const file of pending) {
          for (const id of owners.get(file) ?? []) ids.add(id);
          for (const parent of parents.get(file) ?? []) pending.add(parent);
        }
        callers = [...ids];
        cache.set(path, callers);
      }
      request.pages = callers;
    }
    return { modules: [], roots: [], consumers, partial };
  }
  // A module may be reachable both inside and outside a client subtree.
  const contexts = new Map<string, Set<boolean>>();
  const pending = roots.map((path) => ({ path, client: false }));
  while (pending.length) {
    const { path, client } = pending.pop()!;
    const entry = modules.get(path);
    if (!entry) continue;
    const seen = contexts.get(path) ?? new Set<boolean>();
    if (seen.has(client)) continue;
    seen.add(client);
    contexts.set(path, seen);
    const next =
      entry.boundary === 'client' || (entry.boundary !== 'server' && client);
    for (const child of entry.imports)
      pending.push({ path: child.path, client: next });
  }
  for (const [path, seen] of contexts) {
    const entry = modules.get(path)!;
    if (entry.boundary === 'plain' && seen.has(true))
      entry.boundary = seen.size > 1 ? 'shared' : 'inherited';
  }
  return { modules: [...modules.values()], roots, partial, consumers };
}
