import ts from 'typescript';
import { sourceAt } from '../filesystem.js';
import type { SourceLocation } from '../types/model.js';

export function parseSource(path: string, text: string): ts.SourceFile {
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
}

export function location(source: ts.SourceFile, node: ts.Node): SourceLocation {
  const { line, character } = source.getLineAndCharacterOfPosition(
    node.getStart(source),
  );
  return sourceAt(source.fileName, line + 1, character + 1);
}

export function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return (
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node)?.some((modifier) => modifier.kind === kind) ?? false)
  );
}

export function unwrap(expression: ts.Expression): ts.Expression {
  while (
    ts.isParenthesizedExpression(expression) ||
    ts.isAsExpression(expression) ||
    ts.isSatisfiesExpression(expression) ||
    ts.isTypeAssertionExpression(expression)
  ) {
    expression = expression.expression;
  }
  return expression;
}
