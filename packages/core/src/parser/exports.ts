import ts from 'typescript';
import { hasModifier, unwrap } from './syntax.js';

export interface ValueExport {
  name: string;
  node: ts.Node;
  declaration?: ts.FunctionDeclaration | ts.VariableDeclaration;
}

export function inspectExports(source: ts.SourceFile): {
  values: ValueExport[];
  wildcard: ts.Node | undefined;
} {
  const locals = new Map<string, ValueExport['declaration']>();
  const values: ValueExport[] = [];
  let wildcard: ts.Node | undefined;
  for (const statement of source.statements) {
    if (hasModifier(statement, ts.SyntaxKind.DeclareKeyword)) continue;
    const exported = hasModifier(statement, ts.SyntaxKind.ExportKeyword);
    if (
      ts.isFunctionDeclaration(statement) &&
      statement.name &&
      statement.body
    ) {
      locals.set(statement.name.text, statement);
      if (exported && !hasModifier(statement, ts.SyntaxKind.DefaultKeyword)) {
        values.push({
          name: statement.name.text,
          node: statement.name,
          declaration: statement,
        });
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || !declaration.initializer)
          continue;
        locals.set(declaration.name.text, declaration);
        if (exported)
          values.push({
            name: declaration.name.text,
            node: declaration.name,
            declaration,
          });
      }
    }
  }
  for (const statement of source.statements) {
    if (!ts.isExportDeclaration(statement) || statement.isTypeOnly) continue;
    const clause = statement.exportClause;
    if (!clause) {
      wildcard ??= statement;
    } else if (ts.isNamedExports(clause)) {
      for (const specifier of clause.elements) {
        if (specifier.isTypeOnly) continue;
        const name = specifier.name.text;
        const local = specifier.propertyName?.text ?? name;
        const declaration = statement.moduleSpecifier
          ? undefined
          : locals.get(local);
        values.push({ name, node: specifier.name, declaration });
      }
    }
  }
  return { values, wildcard };
}

export function isPotentialHandler(
  declaration: NonNullable<ValueExport['declaration']>,
): boolean {
  if (ts.isFunctionDeclaration(declaration)) return true;
  if (!declaration.initializer) return false;
  const expression = unwrap(declaration.initializer);
  return (
    ts.isArrowFunction(expression) ||
    ts.isFunctionExpression(expression) ||
    ts.isCallExpression(expression) ||
    ts.isIdentifier(expression) ||
    ts.isPropertyAccessExpression(expression) ||
    ts.isElementAccessExpression(expression) ||
    ts.isConditionalExpression(expression) ||
    ts.isBinaryExpression(expression) ||
    ts.isAwaitExpression(expression)
  );
}
