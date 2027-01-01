import ts from 'typescript';
import { checkerFor, location, parseSource, unwrap } from '../parser/syntax.js';
import type { Route, SourceLocation } from '../types/model.js';
import { localSources, type SourceOptions } from './local-sources.js';

export interface ComponentUse {
  name: string;
  count: number;
  source: SourceLocation;
  definition?: number;
}

export interface ComponentInspection {
  roots: ComponentUse[];
  definitions: { source: SourceLocation; children: ComponentUse[] }[];
  partial: boolean;
}

interface Module {
  source: ts.SourceFile;
  checker: ts.TypeChecker;
}
interface Component {
  file: Module;
  declaration: ts.FunctionLikeDeclaration;
}

// A callback such as items.map(item => <Row/>) belongs to its surrounding
// component. A separately declared component owns its own JSX.
function tagsIn(body: ts.Node) {
  const tags = new Map<
    string,
    { tag: ts.JsxTagNameExpression; count: number }
  >();
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) return;
    if (
      (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
      ts.isVariableDeclaration(node.parent)
    )
      return;
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName;
      const name = tag.getText();
      if (
        ts.isPropertyAccessExpression(tag) ||
        (ts.isIdentifier(tag) && !/^[a-z]|-/u.test(name))
      ) {
        const known = tags.get(name);
        if (known) known.count++;
        else tags.set(name, { tag, count: 1 });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(body);
  return tags;
}

export async function inspectComponents(
  options: SourceOptions & { route: Route },
): Promise<ComponentInspection> {
  const result: ComponentInspection = {
    roots: [],
    definitions: [],
    partial: false,
  };
  const { signal, route } = options;
  signal?.throwIfAborted();
  if (route.kind !== 'page') return result;
  const files = await localSources(options);
  const modules = new Map<string, Module>();
  const ids = new Map<ts.Node, number>();
  let budget = 1000;
  let bytes = 0;

  async function exported(
    path: string,
    name: string,
    depth: number,
  ): Promise<Component | undefined> {
    signal?.throwIfAborted();
    if (depth > 24) return;
    let file = modules.get(path);
    if (!file) {
      if (modules.size >= 250 || !files.allowed(path)) return;
      const text = await files.read(path);
      if (
        text === null ||
        (bytes += Buffer.byteLength(text)) > 12 * 1024 * 1024
      )
        return;
      const source = parseSource(path, text);
      file = { source, checker: checkerFor(source) };
      modules.set(path, file);
    }
    const symbol = file.checker.getSymbolAtLocation(file.source);
    if (!symbol) return;
    const declaration = file.checker
      .getExportsOfModule(symbol)
      .find((x) => x.name === name)?.declarations?.[0];
    if (declaration) return resolve(file, declaration, depth + 1);
  }

  async function imported(
    file: Module,
    id: ts.Expression | undefined,
    name: string,
    depth: number,
  ): Promise<Component | undefined> {
    if (!id || !ts.isStringLiteral(id)) return;
    const { child } = await files.importedFile(file.source.fileName, id.text);
    if (child) return exported(child, name, depth + 1);
  }

  async function resolve(
    file: Module,
    node: ts.Node,
    depth = 0,
  ): Promise<Component | undefined> {
    if (depth > 24) return;
    if (
      ts.isFunctionDeclaration(node) ||
      ts.isArrowFunction(node) ||
      ts.isFunctionExpression(node)
    )
      return node.body ? { file, declaration: node } : undefined;
    if (ts.isVariableDeclaration(node) && node.initializer)
      return resolve(file, unwrap(node.initializer), depth + 1);
    if (ts.isExportAssignment(node))
      return resolve(file, unwrap(node.expression), depth + 1);
    if (ts.isExportSpecifier(node)) {
      const parent = node.parent.parent;
      if (
        !ts.isExportDeclaration(parent) ||
        parent.isTypeOnly ||
        node.isTypeOnly
      )
        return;
      if (parent.moduleSpecifier)
        return imported(
          file,
          parent.moduleSpecifier,
          (node.propertyName ?? node.name).text,
          depth,
        );
      const local =
        file.checker.getExportSpecifierLocalTargetSymbol(node)
          ?.declarations?.[0];
      if (local) return resolve(file, local, depth + 1);
    }
    if (ts.isIdentifier(node)) {
      const binding = file.checker.getSymbolAtLocation(node)?.declarations?.[0];
      if (binding) return resolve(file, binding, depth + 1);
    }
    if (ts.isImportSpecifier(node) || ts.isImportClause(node)) {
      const from = ts.findAncestor(node, ts.isImportDeclaration);
      if (!from || node.isTypeOnly || from.importClause?.isTypeOnly) return;
      return imported(
        file,
        from.moduleSpecifier,
        ts.isImportClause(node)
          ? 'default'
          : (node.propertyName ?? node.name).text,
        depth,
      );
    }
    if (ts.isPropertyAccessExpression(node)) {
      const binding = file.checker.getSymbolAtLocation(node.expression)
        ?.declarations?.[0];
      if (
        binding &&
        ts.isNamespaceImport(binding) &&
        !binding.parent.isTypeOnly
      )
        return imported(
          file,
          binding.parent.parent.moduleSpecifier,
          node.name.text,
          depth,
        );
    }
  }

  async function children(
    component: Component,
    depth: number,
  ): Promise<ComponentUse[]> {
    const { file, declaration } = component;
    const uses: ComponentUse[] = [];
    for (const [name, { tag, count }] of tagsIn(declaration.body!)) {
      signal?.throwIfAborted();
      if (--budget < 0) {
        result.partial = true;
        break;
      }
      const use: ComponentUse = {
        name,
        count,
        source: location(file.source, tag),
      };
      uses.push(use);
      const child = await resolve(file, tag);
      if (!child) {
        result.partial = true;
        continue;
      }
      const existing = ids.get(child.declaration);
      if (existing !== undefined) {
        use.definition = existing;
        continue;
      }
      if (depth >= 24) {
        result.partial = true;
        continue;
      }
      use.definition = result.definitions.length;
      ids.set(child.declaration, use.definition);
      const entry: ComponentInspection['definitions'][number] = {
        source: location(
          child.file.source,
          child.declaration.name ?? child.declaration,
        ),
        children: [],
      };
      result.definitions.push(entry);
      entry.children = await children(child, depth + 1);
    }
    return uses;
  }

  const page = await exported(route.source.path, 'default', 0);
  if (page) result.roots = await children(page, 0);
  else result.partial = true;
  return result;
}
