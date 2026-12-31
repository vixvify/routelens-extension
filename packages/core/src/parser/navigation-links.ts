import ts from 'typescript';
import { inspectExports } from './exports.js';
import { httpMethods } from '../types/model.js';
import { localPath } from '../routing/match-url.js';
import type { SourceLocation } from '../types/model.js';
import { location, parseSource, unwrap } from './syntax.js';

export type NavigationKind =
  | 'Link'
  | 'Anchor'
  | 'Push'
  | 'Replace'
  | 'Redirect'
  | 'Permanent redirect'
  | 'Prefetch'
  | 'Form'
  | 'Location'
  | 'Push state'
  | 'Replace state'
  | 'Fetch'
  | 'Axios'
  | 'Href property'
  | 'Path literal';
export type LinkTarget =
  { path: string } | { template: (string | null)[]; label: string };

export interface NavigationLink {
  kind: NavigationKind;
  target: LinkTarget;
  source: SourceLocation;
  uncertain?: boolean;
  method?: string | null;
}

const routerMethods = new Map<string, NavigationKind>([
  ['push', 'Push'],
  ['replace', 'Replace'],
  ['prefetch', 'Prefetch'],
]);

function checkerFor(source: ts.SourceFile): ts.TypeChecker {
  const options: ts.CompilerOptions = {
    noLib: true,
    noResolve: true,
    allowJs: true,
    jsx: ts.JsxEmit.Preserve,
    target: ts.ScriptTarget.Latest,
  };
  const host: ts.CompilerHost = {
    getSourceFile: (name) => (name === source.fileName ? source : undefined),
    fileExists: () => false,
    readFile: () => undefined,
    getDefaultLibFileName: () => '',
    getCurrentDirectory: () => '',
    getCanonicalFileName: (name) => name,
    getNewLine: () => '\n',
    useCaseSensitiveFileNames: () => true,
    writeFile: () => {},
  };
  return ts.createProgram([source.fileName], options, host).getTypeChecker();
}

export function inspectNavigationLinks(
  path: string,
  text: string,
  includeLiterals = false,
  clients?: {
    exports?: Map<string, string>;
    imports?: Map<string, Map<string, string>>;
  },
): NavigationLink[] {
  if (!clients && !text.includes('/')) return [];
  const source = parseSource(path, text);
  let checker: ts.TypeChecker | undefined;
  const links: NavigationLink[] = [];
  const declaration = (node: ts.Node) =>
    (checker ??= checkerFor(source)).getSymbolAtLocation(node)
      ?.declarations?.[0];

  function imported(
    expression: ts.Expression,
    module: string,
  ): string | undefined {
    const node = unwrap(expression);
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression)
    ) {
      const binding = declaration(node.expression);
      return binding &&
        ts.isNamespaceImport(binding) &&
        moduleOf(binding) === module
        ? node.name.text
        : undefined;
    }
    if (!ts.isIdentifier(node)) return undefined;
    const binding = declaration(node);
    if (!binding || moduleOf(binding) !== module) return undefined;
    if (ts.isImportClause(binding) && !binding.isTypeOnly) return 'default';
    return ts.isImportSpecifier(binding) && !binding.isTypeOnly
      ? (binding.propertyName ?? binding.name).text
      : undefined;
  }

  function isRouter(expression: ts.Expression): boolean {
    let value = unwrap(expression);
    if (ts.isIdentifier(value)) {
      const binding = declaration(value);
      if (
        !binding ||
        !ts.isVariableDeclaration(binding) ||
        !isConst(binding.parent) ||
        !binding.initializer
      )
        return false;
      value = unwrap(binding.initializer);
    }
    return (
      ts.isCallExpression(value) &&
      imported(value.expression, 'next/navigation') === 'useRouter'
    );
  }

  function globalName(node: ts.Expression, name: string): boolean {
    return ts.isIdentifier(node) && node.text === name && !declaration(node);
  }

  function browserApi(node: ts.Expression, name: string): boolean {
    return (
      globalName(node, name) ||
      (ts.isPropertyAccessExpression(node) &&
        node.name.text === name &&
        (globalName(node.expression, 'window') ||
          globalName(node.expression, 'globalThis')))
    );
  }

  function callKind(expression: ts.Expression): NavigationKind | undefined {
    const node = unwrap(expression);
    if (browserApi(node, 'fetch')) return 'Fetch';
    if (ts.isPropertyAccessExpression(node)) {
      const {
        expression: owner,
        name: { text: method },
      } = node;
      if (browserApi(owner, 'history')) {
        if (method === 'pushState') return 'Push state';
        if (method === 'replaceState') return 'Replace state';
      }
      if (
        (method === 'assign' || method === 'replace') &&
        browserApi(owner, 'location')
      )
        return 'Location';
    }
    const name = imported(node, 'next/navigation');
    if (name === 'redirect') return 'Redirect';
    if (name === 'permanentRedirect') return 'Permanent redirect';
    if (ts.isPropertyAccessExpression(node) && isRouter(node.expression))
      return routerMethods.get(node.name.text);
    if (
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteral(node.argumentExpression) &&
      isRouter(node.expression)
    ) {
      return routerMethods.get(node.argumentExpression.text);
    }
    if (!ts.isIdentifier(node)) return undefined;
    const binding = declaration(node);
    if (
      !binding ||
      !ts.isBindingElement(binding) ||
      !ts.isObjectBindingPattern(binding.parent)
    )
      return undefined;
    const variable = binding.parent.parent;
    if (
      !ts.isVariableDeclaration(variable) ||
      !isConst(variable.parent) ||
      !variable.initializer ||
      !isRouter(variable.initializer)
    )
      return undefined;
    const method = binding.propertyName ?? binding.name;
    return ts.isIdentifier(method) || ts.isStringLiteral(method)
      ? routerMethods.get(method.text)
      : undefined;
  }

  const consumed = new Set<ts.Node>();
  const literals: ts.Expression[] = [];
  function constant(node: ts.Identifier) {
    const binding = declaration(node);
    return binding &&
      ts.isVariableDeclaration(binding) &&
      isConst(binding.parent)
      ? binding.initializer
      : undefined;
  }

  function localValue(expression: ts.Expression) {
    const value = unwrap(expression);
    const init = ts.isIdentifier(value) && constant(value);
    return init ? unwrap(init) : value;
  }

  // undefined means absent, null means the effective option is unknown.
  function option(
    expression: ts.Expression | undefined,
    key: string,
  ): string | null | undefined {
    if (!expression) return undefined;
    const obj = localValue(expression);
    if (!ts.isObjectLiteralExpression(obj)) return null;
    for (const field of [...obj.properties].reverse()) {
      if (ts.isSpreadAssignment(field) || ts.isComputedPropertyName(field.name))
        return null;
      if (
        !(ts.isIdentifier(field.name) || ts.isStringLiteral(field.name)) ||
        field.name.text !== key
      )
        continue;
      if (!ts.isPropertyAssignment(field)) return null;
      const value = localValue(field.initializer);
      consumed.add(value);
      return ts.isStringLiteralLike(value) ? value.text : null;
    }
    return undefined;
  }

  function axiosBase(owner: ts.Expression) {
    if (imported(owner, 'axios') === 'default') return '';
    if (clients?.imports && ts.isIdentifier(owner)) {
      const binding = declaration(owner);
      const id = binding && moduleOf(binding);
      const name = id && imported(owner, id);
      if (id && name) return clients.imports.get(id)?.get(name) ?? null;
    }
    const instance = localValue(owner);
    if (
      !ts.isCallExpression(instance) ||
      !ts.isPropertyAccessExpression(instance.expression) ||
      instance.expression.name.text !== 'create' ||
      imported(instance.expression.expression, 'axios') !== 'default'
    )
      return null;
    const base = option(instance.arguments[0], 'baseURL');
    return base === undefined ? '' : base;
  }

  if (clients?.exports && text.includes('axios')) {
    for (const { name, declaration } of inspectExports(source).values) {
      if (
        !declaration ||
        !ts.isVariableDeclaration(declaration) ||
        !isConst(declaration.parent) ||
        !declaration.initializer
      )
        continue;
      const base = axiosBase(declaration.initializer);
      if (base !== null) clients.exports.set(name, base);
    }
    for (const statement of source.statements) {
      if (!ts.isExportAssignment(statement) || statement.isExportEquals)
        continue;
      const base = axiosBase(statement.expression);
      if (base !== null) clients.exports.set('default', base);
    }
  }

  // Only evaluate bounded string structure. Unresolved pieces stay symbolic.
  function fragment(node: ts.Expression, depth: number): string {
    if (depth > 8) return placeholder;
    const value = unwrap(node);
    consumed.add(value);
    if (ts.isStringLiteralLike(value))
      return value.text.includes(placeholder) ? placeholder : value.text;
    if (ts.isIdentifier(value)) {
      const init = constant(value);
      if (init) return fragment(init, depth + 1);
    }
    if (ts.isTemplateExpression(value)) {
      let result = value.head.text;
      for (const span of value.templateSpans) {
        result += fragment(span.expression, depth + 1) + span.literal.text;
        if (result.length > 8192) return placeholder;
      }
      return result;
    }
    if (
      ts.isBinaryExpression(value) &&
      value.operatorToken.kind === ts.SyntaxKind.PlusToken
    ) {
      const result =
        fragment(value.left, depth + 1) + fragment(value.right, depth + 1);
      return result.length <= 8192 ? result : placeholder;
    }
    return placeholder;
  }

  function add(
    kind: NavigationKind,
    expression: ts.Expression,
    depth = 0,
    uncertain = false,
    origin = expression,
    method?: string | null,
    base = '',
  ): void {
    if (depth > 8) return;
    const value = unwrap(expression);
    if (ts.isIdentifier(value)) {
      const init = constant(value);
      if (init)
        return add(kind, init, depth + 1, uncertain, origin, method, base);
    }
    if (ts.isConditionalExpression(value)) {
      add(kind, value.whenTrue, depth + 1, true, undefined, method, base);
      add(kind, value.whenFalse, depth + 1, true, undefined, method, base);
      return;
    }
    if (kind === 'Link' && ts.isObjectLiteralExpression(value)) {
      const fields = value.properties.filter(ts.isPropertyAssignment);
      if (
        fields.length !== value.properties.length ||
        fields.some((field) => ts.isComputedPropertyName(field.name))
      )
        return;
      const pathname = fields.filter(
        ({ name }) =>
          (ts.isIdentifier(name) || ts.isStringLiteral(name)) &&
          name.text === 'pathname',
      );
      if (pathname.length === 1 && pathname[0])
        add(
          kind,
          pathname[0].initializer,
          depth + 1,
          uncertain,
          origin,
          method,
        );
      return;
    }
    const raw = fragment(value, 0);
    if (
      base &&
      (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/iu.test(raw) ||
        raw.startsWith(placeholder))
    )
      return;
    const target = targetFrom(
      base ? base.replace(/\/+$/u, '') + '/' + raw.replace(/^\/+/, '') : raw,
    );
    if (target)
      links.push({
        kind,
        target,
        source: location(source, origin),
        ...(method !== undefined ? { method } : {}),
        ...(uncertain ? { uncertain: true } : {}),
      });
  }

  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName;
      const isAnchor = ts.isIdentifier(tag) && tag.text === 'a';
      const isForm = ts.isIdentifier(tag) && tag.text === 'form';
      const isLink =
        (ts.isIdentifier(tag) || ts.isPropertyAccessExpression(tag)) &&
        imported(tag, 'next/link') === 'default';
      if (isAnchor || isLink || isForm) {
        // A later spread can override an earlier explicit href.
        const href = [...node.attributes.properties]
          .reverse()
          .find(
            (property) =>
              ts.isJsxSpreadAttribute(property) ||
              (ts.isIdentifier(property.name) &&
                property.name.text === (isForm ? 'action' : 'href')),
          );
        if (href && ts.isJsxAttribute(href) && href.initializer) {
          const value = ts.isJsxExpression(href.initializer)
            ? href.initializer.expression
            : href.initializer;
          if (value && ts.isExpression(value))
            add(isAnchor ? 'Anchor' : isForm ? 'Form' : 'Link', value);
        }
      }
    } else if (ts.isCallExpression(node)) {
      const kind = callKind(node.expression);
      const argument =
        node.arguments[
          kind === 'Push state' || kind === 'Replace state' ? 2 : 0
        ];
      if (argument && !ts.isSpreadElement(argument)) {
        const callee = unwrap(node.expression);
        if (kind === 'Fetch') {
          const method = option(node.arguments[1], 'method');
          add(
            kind,
            argument,
            0,
            false,
            argument,
            method === undefined
              ? 'GET'
              : (httpMethods.find((m) => m === method?.toUpperCase()) ?? null),
          );
        } else if (kind) add(kind, argument);
        else if (
          ts.isPropertyAccessExpression(callee) &&
          /^(get|put|post|delete|patch|options|head)$/u.test(callee.name.text)
        ) {
          const method = callee.name.text.toUpperCase();
          const client = axiosBase(callee.expression);
          if (client !== null) {
            const options =
              node.arguments[['POST', 'PUT', 'PATCH'].includes(method) ? 2 : 1];
            const override = option(options, 'baseURL');
            const base = override === undefined ? client : override;
            if (base !== null && (!base || /^\/(?!\/)[^?#\\]*$/u.test(base)))
              add('Axios', argument, 0, false, argument, method, base);
          }
        }
      }
    } else if (
      ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
      node.name.text === 'href'
    ) {
      add('Href property', node.initializer, 0, true);
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken
    ) {
      const lhs = node.left;
      if (
        browserApi(lhs, 'location') ||
        (ts.isPropertyAccessExpression(lhs) &&
          lhs.name.text === 'href' &&
          browserApi(lhs.expression, 'location'))
      )
        add('Location', node.right);
    } else if (
      includeLiterals &&
      ((ts.isStringLiteralLike(node) && node.text.startsWith('/')) ||
        (ts.isTemplateExpression(node) && node.head.text.startsWith('/')))
    ) {
      if (
        !ts.isImportDeclaration(node.parent) &&
        !ts.isExportDeclaration(node.parent)
      )
        literals.push(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  for (const literal of literals) {
    if (!consumed.has(literal) && !ts.isBinaryExpression(literal.parent))
      add('Path literal', literal, 0, true);
  }
  return links;
}

function moduleOf(node: ts.Node): string | undefined {
  const declaration = ts.findAncestor(node, ts.isImportDeclaration);
  return declaration &&
    ts.isStringLiteral(declaration.moduleSpecifier) &&
    !declaration.importClause?.isTypeOnly
    ? declaration.moduleSpecifier.text
    : undefined;
}

function isConst(node: ts.Node): boolean {
  return (
    ts.isVariableDeclarationList(node) && !!(node.flags & ts.NodeFlags.Const)
  );
}

const placeholder = '\uFFF0';
function targetFrom(input: string): LinkTarget | null {
  const path = localPath(input);
  if (path === null) return null;
  if (!path.includes(placeholder)) return { path };
  const parts = path.slice(1).split('/');
  if (
    !parts.some((part) => part && !part.includes(placeholder)) ||
    parts.some((part) => part !== placeholder && part.includes(placeholder))
  )
    return null;
  return {
    template: parts.map((part) =>
      part === placeholder ? null : decodeURIComponent(part),
    ),
    label: path.replaceAll(placeholder, '${…}'),
  };
}
