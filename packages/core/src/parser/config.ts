import ts from 'typescript';
import { nextConfigNames } from '../discovery/discover.js';
import {
  readProjectFile,
  resolveProjectFile,
  sourceAt,
} from '../filesystem.js';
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
    let text: string | null;
    try {
      if (!(await resolveProjectFile(project.root, path))) continue;
      text = await readProjectFile(project.root, path, 512 * 1024, signal);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code !== 'EACCES' && code !== 'EPERM') throw error;
      text = null;
    }
    if (text === null) {
      return {
        diagnostic: {
          code: 'unreadable-next-config',
          severity: 'warning',
          message:
            'RouteLens could not read the Next.js configuration. The scan uses the default JS and TS extensions.',
          evidence: 'The configuration must be readable and at most 512 KiB.',
          source: sourceAt(path),
        },
      };
    }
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
          'Supported configuration exports an object with a literal pageExtensions array.',
        source: initializer ? location(source, initializer) : sourceAt(path),
      },
    };
  }
  return {};
}

function configObject(
  source: ts.SourceFile,
): ts.ObjectLiteralExpression | undefined {
  const exports: { value: ts.Expression; statement: ts.Statement }[] = [];
  for (const statement of source.statements) {
    if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
      exports.push({ value: statement.expression, statement });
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
        exports.push({ value: right, statement });
      }
    }
  }
  const candidate = exports[0];
  if (!candidate || exports.length !== 1) return undefined;
  const object = unwrap(candidate.value);
  if (ts.isObjectLiteralExpression(object)) return object;
  if (!ts.isIdentifier(object)) return undefined;

  let binding: ts.ObjectLiteralExpression | undefined;
  for (const statement of source.statements) {
    if (
      statement === candidate.statement ||
      ts.isImportDeclaration(statement) ||
      ts.isInterfaceDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement) ||
      ts.isEmptyStatement(statement)
    )
      continue;
    if (
      !ts.isVariableStatement(statement) ||
      !(statement.declarationList.flags & ts.NodeFlags.Const) ||
      statement.declarationList.declarations.length !== 1 ||
      binding
    )
      return undefined;
    const declaration = statement.declarationList.declarations[0];
    if (
      !declaration?.initializer ||
      !ts.isIdentifier(declaration.name) ||
      declaration.name.text !== object.text
    )
      return undefined;
    const value = unwrap(declaration.initializer);
    if (!ts.isObjectLiteralExpression(value)) return undefined;
    binding = value;
  }
  return binding;
}
