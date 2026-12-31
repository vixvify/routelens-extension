import * as vscode from 'vscode';
import { Inspector } from './webview/inspector';
import { AnalysisService } from './services/analysis-service';
import { RouteTree } from './providers/route-tree';
import { registerCommands } from './commands/routes';
import { registerNavigation } from './commands/navigation';
import { publishProblems } from './providers/problems';
import { registerRouteCodeLens } from './providers/route-lens';

export function activate(context: vscode.ExtensionContext): void {
  const service = new AnalysisService();
  const inspector = new Inspector(context.extensionUri, service);
  const tree = new RouteTree();
  const view = vscode.window.createTreeView('routelens.routes', {
    treeDataProvider: tree,
  });
  view.message = 'Discovering App Router projects…';
  const problems = vscode.languages.createDiagnosticCollection('routelens');
  context.subscriptions.push(
    service,
    inspector,
    tree,
    view,
    problems,
    registerRouteCodeLens(service),
    registerCommands(service, inspector),
    registerNavigation(service),
    service.onDidChange((state) => {
      tree.update(state);
      publishProblems(
        problems,
        state.status === 'ready' ? state.analysis : undefined,
        service.selectedProject?.root,
      );
      view.description =
        state.status === 'ready' ? state.analysis.project.name : undefined;
      switch (state.status) {
        case 'ready':
          view.message = state.analysis.files.length
            ? undefined
            : 'No App Router files found.';
          break;
        case 'loading':
          view.message = 'Analyzing App Router files…';
          break;
        case 'select-project':
          view.message = 'Use RouteLens: Select Project to choose a project.';
          break;
        default:
          view.message = state.message;
      }
    }),
  );
  void service.ensure();
}
