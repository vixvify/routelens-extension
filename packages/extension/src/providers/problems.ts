import * as vscode from 'vscode';
import type { Analysis, Diagnostic } from '@routelens/core/model';

const severity = {
  error: vscode.DiagnosticSeverity.Error,
  warning: vscode.DiagnosticSeverity.Warning,
  info: vscode.DiagnosticSeverity.Information,
} satisfies Record<Diagnostic['severity'], vscode.DiagnosticSeverity>;

export function publishProblems(
  collection: vscode.DiagnosticCollection,
  analysis?: Analysis,
  projectRoot?: string,
): void {
  collection.clear();
  if (!analysis || !projectRoot) return;

  const byPath = new Map<string, vscode.Diagnostic[]>();
  for (const item of analysis.diagnostics) {
    if (item.code === 'unreadable-directory') continue;
    const { path, line, column } = item.source;
    const start = new vscode.Position(line - 1, column - 1);
    const range = new vscode.Range(start, start.translate(0, 1));
    const diagnostic = new vscode.Diagnostic(
      range,
      `${item.message}\n${item.evidence}`,
      severity[item.severity],
    );
    diagnostic.source = 'RouteLens';
    diagnostic.code = item.code;
    const items = byPath.get(path) ?? [];
    items.push(diagnostic);
    byPath.set(path, items);
  }
  const base = vscode.Uri.file(projectRoot);
  collection.set(
    [...byPath].map(([path, items]) => [
      vscode.Uri.joinPath(base, path),
      items,
    ]),
  );
}
