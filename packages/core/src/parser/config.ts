import ts from 'typescript';
import { nextConfigNames } from '../discovery/discover.js';
import { readProjectFile, sourceAt } from '../filesystem.js';
import type { Diagnostic, Project } from '../types/model.js';
import { location, parseSource, unwrap } from './syntax.js';

export async function inspectPageExtensions(
  project: Project,
  signal?: AbortSignal,
): Promise<{
  extensions?: string[];
  diagnostic?: Diagnostic;
}> {
  for (const path of nextConfigNames) {
    const text = await readProjectFile(project.root, path, 512 * 1024, signal);
    if (text === null) continue;
    const source = parseSource(path, text);
    const initializer = configObject(source);
    if (initializer) {
      const properties = initializer.properties.filter(
        (property) =>
          property.name &&
          (ts.isIdentifier(property.name) ||
            ts.isStringLiteral(property.name)) &&
          property.name.text === 'pageExtensions',
      );
      if (
        properties.length === 1 &&
        !initializer.properties.some(
          (property) =>
            ts.isSpreadAssignment(property) ||
            (property.name && ts.isComputedPropertyName(property.name)),
        )
      ) {
        const property = properties[0];
        if (property && ts.isPropertyAssignment(property)) {
          const value = unwrap(property.initializer);
          if (ts.isArrayLiteralExpression(value)) {
            const extensions = value.elements.map((item) =>
              ts.isStringLiteral(item) ? item.text : '',
            );
            if (
              extensions.length &&
              extensions.every((suffix) =>
                /^[\w-]+(?:\.[\w-]+)*$/u.test(suffix),
              )
            ) {
              return { extensions: [...new Set(extensions)] };
            }
          }
        }
      }
      if (
        !properties.length &&
        initializer.properties.every(
          (property) =>
            !ts.isSpreadAssignment(property) &&
            (!property.name || !ts.isComputedPropertyName(property.name)),
        )
      )
        return {};
    }
    return {
      diagnostic: {
        code: 'unresolved-page-extensions',
        severity: 'warning',
        message:
          'RouteLens could not resolve pageExtensions from this configuration. The scan uses the default JS and TS extensions.',
        evidence:
          'Supported configuration is a direct object export with a literal pageExtensions array.',
        source: initializer ? location(source, initializer) : sourceAt(path),
      },
    };
  }
  return {};
}

function configObject(
  source: ts.SourceFile,
): ts.ObjectLiteralExpression | undefined {
  const exports: ts.Expression[] = [];
  for (const statement of source.statements) {
    if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
      exports.push(statement.expression);
    } else if (
      ts.isExpressionStatement(statement) &&
      ts.isBinaryExpression(statement.expression)
    ) {
      const { left, operatorToken, right } = statement.expression;
      if (
        operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(left) &&
        left.name.text === 'exports' &&
        ts.isIdentifier(left.expression) &&
        left.expression.text === 'module'
      ) {
        exports.push(right);
      }
    }
  }
  const candidate = exports[0];
  if (!candidate || exports.length !== 1) return undefined;
  const object = unwrap(candidate);
  return ts.isObjectLiteralExpression(object) ? object : undefined;
}
