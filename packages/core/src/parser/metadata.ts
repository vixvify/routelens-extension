import ts from 'typescript';
import type { MetadataField } from '../types/model.js';
import type { ValueExport } from './exports.js';
import { location, unwrap } from './syntax.js';

const fields = new Set([
  'title',
  'description',
  'keywords',
  'openGraph',
  'twitter',
  'alternates',
  'robots',
  'applicationName',
  'category',
]);
const nested = new Set([
  'title',
  'description',
  'default',
  'absolute',
  'template',
  'siteName',
  'type',
  'locale',
  'images',
  'url',
  'width',
  'height',
  'alt',
  'card',
  'canonical',
  'index',
  'follow',
]);

// Only display selected public metadata literals. Never evaluate a generator or resolve imported values.
export function inspectMetadata(
  source: ts.SourceFile,
  exports: ValueExport[],
): MetadataField[] {
  const declarations = exports.filter(
    (item) => item.name === 'metadata' || item.name === 'generateMetadata',
  );
  if (!declarations.length) return [];
  const constants = new Map<string, ts.Expression>();
  for (const statement of source.statements) {
    if (
      !ts.isVariableStatement(statement) ||
      !(statement.declarationList.flags & ts.NodeFlags.Const)
    )
      continue;
    for (const v of statement.declarationList.declarations) {
      if (ts.isIdentifier(v.name) && v.initializer)
        constants.set(v.name.text, v.initializer);
    }
  }
  const result: MetadataField[] = [];
  function record(key: string, value: string | null, node: ts.Node) {
    result.push({
      key: key || 'metadata',
      value,
      source: location(source, node),
    });
  }
  function walk(
    expr: ts.Expression,
    key: string,
    node: ts.Node,
    depth = 0,
  ): void {
    if (result.length >= 100) return;
    const value = unwrap(expr);
    if (depth > 8) return record(key, null, node);
    if (ts.isIdentifier(value)) {
      const local = constants.get(value.text);
      if (local) return walk(local, key, node, depth + 1);
    }
    if (ts.isObjectLiteralExpression(value)) {
      const before = result.length;
      for (const field of value.properties) {
        if (result.length >= 100) break;
        if (
          ts.isSpreadAssignment(field) ||
          ts.isComputedPropertyName(field.name)
        ) {
          record(key, null, field);
          continue;
        }
        if (!ts.isIdentifier(field.name) && !ts.isStringLiteral(field.name))
          continue;
        const name = field.name.text;
        if (!(key ? nested : fields).has(name)) continue;
        const child = key ? key + '.' + name : name;
        if (ts.isPropertyAssignment(field))
          walk(field.initializer, child, field.name, depth + 1);
        else if (ts.isShorthandPropertyAssignment(field))
          walk(field.name, child, field.name, depth + 1);
        else record(child, null, field.name);
      }
      if (before === result.length) record(key, null, node);
      return;
    }
    if (key && ts.isArrayLiteralExpression(value)) {
      for (const [index, item] of value.elements.entries()) {
        if (result.length >= 100) break;
        walk(item, key + '[' + index + ']', item, depth + 1);
      }
      return;
    }
    let literal: string | null = null;
    if (key && ts.isStringLiteralLike(value)) {
      literal = value.text.slice(0, 512);
      if (/(?:url|canonical|images(?:\[\d+\])?)$/u.test(key)) {
        literal = literal.split(/[?#]/u)[0] || null;
        if (
          literal &&
          /^(?:(?:https?:)?\/\/[^/]*@|data:|javascript:)/iu.test(literal)
        )
          literal = null;
      }
    } else if (
      key &&
      (ts.isNumericLiteral(value) ||
        value.kind === ts.SyntaxKind.TrueKeyword ||
        value.kind === ts.SyntaxKind.FalseKeyword)
    )
      literal = value.getText(source);
    record(key, literal, node);
  }
  for (const { name, declaration, node } of declarations) {
    if (
      name === 'metadata' &&
      declaration &&
      ts.isVariableDeclaration(declaration) &&
      declaration.initializer
    )
      walk(declaration.initializer, '', node);
    else record(name, null, node);
  }
  return result;
}
