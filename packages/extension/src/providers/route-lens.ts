import * as vscode from 'vscode';
import { isInside, relativePath } from '@routelens/core';
import type { AnalysisService } from '../services/analysis-service';

export function registerRouteCodeLens(
  service: AnalysisService,
): vscode.Disposable {
  const changes = new vscode.EventEmitter<void>();
  const onConfiguration = vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration('routelens.codeLens.enabled'))
      changes.fire();
  });
  const onAnalysis = service.onDidChange(() => changes.fire());
  const provider = vscode.languages.registerCodeLensProvider(
    { scheme: 'file', pattern: '**/app/**/*' },
    {
      onDidChangeCodeLenses: changes.event,
      provideCodeLenses(document, token) {
        const { state, selectedProject } = service;
        if (
          token.isCancellationRequested ||
          !selectedProject ||
          state.status !== 'ready' ||
          !vscode.workspace.isTrusted ||
          !isInside(selectedProject.root, document.uri.fsPath) ||
          !vscode.workspace
            .getConfiguration('routelens.codeLens', document.uri)
            .get<boolean>('enabled', true)
        )
          return [];
        const route = service.route(
          relativePath(selectedProject.root, document.uri.fsPath),
          state.snapshot,
        );
        if (!route) return [];
        const names = route.methods.map(({ name }) => name).join(', ');
        const url = route.urlPattern ?? 'Unresolved URL';
        const kind = route.parameters.length
          ? 'Dynamic pattern'
          : route.urlPattern
            ? 'Static pattern'
            : 'App Router branch';
        const title =
          route.kind === 'handler'
            ? `API ${url}${names ? ` · ${names}` : ''}`
            : `Route ${url} · ${kind}`;
        return [
          new vscode.CodeLens(new vscode.Range(0, 0, 0, 0), {
            title,
            command: 'routelens.showRoute',
            arguments: [{ routeId: route.id, snapshot: state.snapshot }],
          }),
        ];
      },
    },
  );
  return vscode.Disposable.from(changes, onConfiguration, onAnalysis, provider);
}
