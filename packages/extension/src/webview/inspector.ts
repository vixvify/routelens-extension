import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import { parseClientMessage } from '@routelens/core/protocol';
import type { HostMessage } from '@routelens/core/protocol';
import type { AnalysisService } from '../services/analysis-service';

export class Inspector implements vscode.Disposable {
  private panel?: vscode.WebviewPanel;
  private routeId: string | null = null;
  private selectedProjectId: string | null = null;
  private pendingReveal: string | null = null;
  private ready = false;
  private inspection?: AbortController;
  private readonly listener: vscode.Disposable;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly service: AnalysisService,
  ) {
    this.listener = service.onDidChange((state) => {
      this.inspection?.abort();
      if (
        this.selectedProjectId !== state.selectedProjectId ||
        (this.routeId && !service.route(this.routeId))
      ) {
        this.routeId = null;
        this.pendingReveal = null;
      }
      this.selectedProjectId = state.selectedProjectId;
      this.post(
        state.status === 'error'
          ? { type: 'analysisError', state }
          : { type: 'analysisUpdated', state, routeId: this.routeId },
      );
    });
  }

  show(): void {
    if (this.panel) {
      this.panel.reveal();
      return;
    }
    const assets = vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview');
    const panel = vscode.window.createWebviewPanel(
      'routelens.inspector',
      'RouteLens',
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        enableFindWidget: true,
        localResourceRoots: [assets],
      },
    );
    this.panel = panel;
    const receiver = panel.webview.onDidReceiveMessage((incoming: unknown) => {
      const message = parseClientMessage(incoming);
      if (!message) return;
      switch (message.type) {
        case 'ready':
          this.ready = true;
          this.post({
            type: 'initialAnalysis',
            state: this.service.state,
            routeId: this.routeId,
          });
          if (this.pendingReveal) this.selectRoute(this.pendingReveal);
          break;
        case 'refresh':
          void this.service.refresh();
          break;
        case 'selectProject':
          void this.service.selectProject(message.projectId);
          break;
        case 'selectRoute':
          if (this.service.route(message.routeId, message.snapshot))
            this.routeId = message.routeId;
          break;
        case 'openSource':
          void this.service.openSource(message.source, message.snapshot);
          break;
        case 'findRouteLinks':
        case 'inspectDependencies':
          void this.search(message.type, message.routeId, message.snapshot);
          break;
      }
    });
    const visibility = panel.onDidChangeViewState(({ webviewPanel }) => {
      if (!webviewPanel.visible) {
        this.ready = false;
        this.inspection?.abort();
      }
    });
    panel.onDidDispose(() => {
      this.inspection?.abort();
      receiver.dispose();
      visibility.dispose();
      this.panel = undefined;
      this.ready = false;
    });
    const nonce = randomBytes(16).toString('base64');
    const { webview } = panel;
    const script = webview.asWebviewUri(vscode.Uri.joinPath(assets, 'main.js'));
    const style = webview.asWebviewUri(vscode.Uri.joinPath(assets, 'main.css'));
    webview.html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src ${webview.cspSource} 'unsafe-inline';">
  <link rel="stylesheet" href="${style}">
  <title>RouteLens</title>
</head>
<body>
  <div id="root"></div>
  <script type="module" nonce="${nonce}" src="${script}"></script>
</body>
</html>`;
  }

  dispose(): void {
    this.panel?.dispose();
    this.listener.dispose();
  }

  selectRoute(routeId: string): void {
    this.routeId = routeId;
    this.pendingReveal = this.ready ? null : routeId;
    if (this.ready) this.post({ type: 'routeSelected', routeId });
  }

  private async search(
    type: 'findRouteLinks' | 'inspectDependencies',
    routeId: string,
    snapshot: number,
  ): Promise<void> {
    this.inspection?.abort();
    const controller = new AbortController();
    this.inspection = controller;
    if (type === 'inspectDependencies') {
      const result = await this.service
        .dependencies(routeId, snapshot, controller.signal)
        .catch(() => null);
      if (!controller.signal.aborted)
        this.post({
          type: 'dependencies',
          routeId,
          snapshot,
          result: result ?? null,
        });
      return;
    }
    const links = await this.service
      .findLinks(routeId, snapshot, controller.signal)
      .catch(() => null);
    if (!controller.signal.aborted)
      this.post({
        type: 'routeLinks',
        routeId,
        snapshot,
        links: links ?? null,
      });
  }

  private post(message: HostMessage): void {
    if (this.ready) void this.panel?.webview.postMessage(message);
  }
}
