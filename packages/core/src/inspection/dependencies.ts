import { projectSources } from '../navigation/link-index.js';
import { inspectNavigationLinks } from '../parser/navigation-links.js';
import { RouteMatcher, matchesRouteTemplate } from '../routing/match-url.js';
import { posix } from 'node:path';
import ts from 'typescript';
import { sourceAt } from '../filesystem.js';
import { localSources, type SourceOptions } from './local-sources.js';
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

interface Options extends SourceOptions {
  route: Route;
  routes: readonly Route[];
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
  const { read, allowed, importedFile, extensions } =
    await localSources(options);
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
  let partial = false;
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
      const { child, expected } = await importedFile(path, id);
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
