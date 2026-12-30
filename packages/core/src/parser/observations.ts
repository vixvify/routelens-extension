import ts from 'typescript';
import type { Observation } from '../types/model.js';
import type { ValueExport } from './exports.js';
import { location, unwrap } from './syntax.js';

const settings = new Map<string, readonly string[]>([
  ['dynamic', ['auto', 'force-dynamic', 'error', 'force-static']],
  [
    'fetchCache',
    [
      'auto',
      'default-cache',
      'only-cache',
      'force-cache',
      'force-no-store',
      'default-no-store',
      'only-no-store',
    ],
  ],
  ['runtime', ['nodejs', 'edge', 'experimental-edge']],
  ['preferredRegion', ['auto', 'global', 'home']],
  ['revalidate', []],
  ['dynamicParams', []],
  ['maxDuration', []],
]);

const dynamicApis: Readonly<Record<string, readonly string[]>> = {
  'next/headers': ['cookies', 'headers', 'draftMode'],
  'next/server': ['connection'],
  'next/cache': ['unstable_noStore'],
};

export function observeRendering(
  source: ts.SourceFile,
  exports: ValueExport[],
): Observation[] {
  const observations: Observation[] = [];
  const add = (
    kind: Observation['kind'],
    name: string,
    evidence: string,
    node: ts.Node,
  ) => {
    observations.push({ kind, name, evidence, source: location(source, node) });
  };
  for (const statement of source.statements) {
    if (
      !ts.isExpressionStatement(statement) ||
      !ts.isStringLiteral(statement.expression)
    )
      break;
    if (statement.expression.text === 'use client') {
      add('directive', 'use client', 'File-level directive', statement);
      break;
    }
  }
  for (const value of exports) {
    const { name, declaration } = value;
    if (!declaration) continue;
    if (name === 'generateStaticParams') {
      add('export', name, 'Explicit source export', value.node);
      continue;
    }
    const knownStrings = settings.get(name);
    if (
      !knownStrings ||
      !ts.isVariableDeclaration(declaration) ||
      !declaration.initializer
    )
      continue;
    const initializer = unwrap(declaration.initializer);
    let evidence = 'Explicit declaration with an unresolved value';
    if (
      ts.isNumericLiteral(initializer) &&
      (name === 'revalidate' || name === 'maxDuration')
    ) {
      evidence = String(Number(initializer.text));
    } else if (
      (initializer.kind === ts.SyntaxKind.TrueKeyword ||
        initializer.kind === ts.SyntaxKind.FalseKeyword) &&
      (name === 'dynamicParams' || name === 'revalidate')
    ) {
      evidence =
        initializer.kind === ts.SyntaxKind.TrueKeyword ? 'true' : 'false';
    } else if (
      ts.isStringLiteral(initializer) &&
      knownStrings.includes(initializer.text)
    ) {
      evidence = initializer.text;
    }
    add('segment-config', name, evidence, value.node);
  }

  const aliases = new Map<string, { name: string; module: string }>();
  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.importClause?.isTypeOnly
    )
      continue;
    const module = statement.moduleSpecifier.text;
    if (!Object.hasOwn(dynamicApis, module)) continue;
    const names = dynamicApis[module];
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const specifier of bindings.elements) {
      const name = specifier.propertyName?.text ?? specifier.name.text;
      if (!specifier.isTypeOnly && names?.includes(name))
        aliases.set(specifier.name.text, { name, module });
    }
  }
  if (aliases.size) {
    const calls: ts.CallExpression[] = [];
    const shadowed = new Set<string>();
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) calls.push(node);
      // A local declaration with the same spelling makes this syntax-only check inconclusive.
      if (
        ts.isVariableDeclaration(node) ||
        ts.isParameter(node) ||
        ts.isBindingElement(node) ||
        ts.isFunctionExpression(node) ||
        ts.isFunctionDeclaration(node) ||
        ts.isClassDeclaration(node) ||
        ts.isClassExpression(node)
      ) {
        if (node.name && ts.isIdentifier(node.name))
          shadowed.add(node.name.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    const reported = new Set<string>();
    for (const call of calls) {
      const callee = unwrap(call.expression);
      if (
        !ts.isIdentifier(callee) ||
        shadowed.has(callee.text) ||
        reported.has(callee.text)
      )
        continue;
      const api = aliases.get(callee.text);
      if (!api) continue;
      reported.add(callee.text);
      add(
        'dynamic-api',
        api.name,
        `Call to named import from ${api.module}`,
        callee,
      );
    }
  }
  return observations;
}
