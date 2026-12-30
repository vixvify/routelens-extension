import * as vscode from 'vscode';
import { parseClientMessage } from '@routelens/core/protocol';
import type { AnalysisService } from '../services/analysis-service';
import type { Inspector } from '../webview/inspector';
import { exportRouteReport } from './export';

export function registerCommands(
  service: AnalysisService,
  inspector: Inspector,
): vscode.Disposable {
  const register = vscode.commands.registerCommand;
  return vscode.Disposable.from(
    register('routelens.exportReport', () => exportRouteReport(service)),
    register('routelens.openInspector', () => {
      inspector.show();
      void service.ensure();
    }),
    register('routelens.refresh', async () => {
      await service.refresh();
      const { state } = service;
      if (state.status === 'error' || state.status === 'unsupported') {
        void vscode.window.showWarningMessage(state.message);
      }
    }),
    register('routelens.selectProject', async () => {
      await service.ensure();
      const choice = await vscode.window.showQuickPick(
        service.state.projects.map((project) => ({
          label: project.name,
          description: project.location,
          detail: project.appDir ?? 'No App Router directory',
          projectId: project.id,
          picked: project.id === service.state.selectedProjectId,
        })),
        { placeHolder: 'Select a Next.js project', matchOnDescription: true },
      );
      if (choice) await service.selectProject(choice.projectId);
    }),
    register('routelens.goToRoute', async (routeId?: unknown) => {
      await service.ensure();
      const { state } = service;
      if (state.status !== 'ready') {
        if (routeId === undefined) {
          const detail =
            state.status === 'error' || state.status === 'unsupported'
              ? state.message
              : 'Select an App Router project before searching its routes.';
          void vscode.window.showInformationMessage(detail);
        }
        return false;
      }
      if (typeof routeId === 'string') {
        const route = service.route(routeId, state.snapshot);
        return route ? service.openSource(route.source, state.snapshot) : false;
      }
      const pick = await vscode.window.showQuickPick(
        state.analysis.routes.map((route) => ({
          label: route.urlPattern ?? route.directory,
          description:
            route.kind === 'page'
              ? 'Page'
              : route.methods.map(({ name }) => name).join(', ') ||
                'Route handler',
          detail: route.source.path,
          source: route.source,
        })),
        {
          placeHolder: state.analysis.routes.length
            ? 'Search URL or source path'
            : 'No routes found',
          matchOnDescription: true,
          matchOnDetail: true,
        },
      );
      return pick ? service.openSource(pick.source, state.snapshot) : false;
    }),
    register('routelens.openSource', (source: unknown, snapshot: unknown) => {
      const message = parseClientMessage({
        type: 'openSource',
        source,
        snapshot,
      });
      if (message?.type === 'openSource')
        return service.openSource(message.source, message.snapshot);
    }),
    register('routelens.showRoute', (argument: unknown) => {
      const selection =
        typeof argument === 'string'
          ? argument
          : argument &&
              typeof argument === 'object' &&
              'routeId' in argument &&
              typeof argument.routeId === 'string'
            ? argument.routeId
            : null;
      const snapshot =
        argument &&
        typeof argument === 'object' &&
        'snapshot' in argument &&
        typeof argument.snapshot === 'number'
          ? argument.snapshot
          : undefined;
      if (!selection || !service.route(selection, snapshot)) return false;
      inspector.show();
      inspector.selectRoute(selection);
      return true;
    }),
  );
}
