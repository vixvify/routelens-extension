import * as vscode from 'vscode';
import {
  isInside,
  isPrimaryRoute,
  relativePath,
  RouteMatcher,
  routesForFile,
  urlPath,
} from '@routelens/core';
import type { Route } from '@routelens/core/model';
import { parseClientMessage } from '@routelens/core/protocol';
import type { AnalysisService } from '../services/analysis-service';

async function readyAnalysis(service: AnalysisService) {
  await service.ensure();
  const { selectedProject, state } = service;
  if (
    !vscode.workspace.isTrusted ||
    !selectedProject ||
    state.status !== 'ready'
  ) {
    void vscode.window.showInformationMessage(
      'Select an App Router project to search its routes.',
    );
    return null;
  }
  return {
    project: selectedProject,
    analysis: state.analysis,
    snapshot: state.snapshot,
  };
}

function routeItem(route: Route, description?: string) {
  return {
    route,
    label: route.urlPattern ?? route.directory,
    description: [route.kind === 'handler' ? 'API' : 'Page', description]
      .filter(Boolean)
      .join(' · '),
    detail: route.source.path,
  };
}

async function findRoutesForFile(
  service: AnalysisService,
  argument: unknown,
): Promise<boolean> {
  const uri =
    argument instanceof vscode.Uri
      ? argument
      : vscode.window.activeTextEditor?.document.uri;
  const ready = await readyAnalysis(service);
  if (!ready) return false;
  if (
    !uri ||
    uri.scheme !== 'file' ||
    !isInside(ready.project.root, uri.fsPath)
  ) {
    void vscode.window.showInformationMessage(
      'Open a source file in the selected RouteLens project.',
    );
    return false;
  }
  const path = relativePath(ready.project.root, uri.fsPath);
  const related = routesForFile(ready.analysis.routes, path);
  if (!related.length) {
    void vscode.window.showInformationMessage(
      'No App Router entries are associated with this file.',
    );
    return false;
  }
  const pick = await vscode.window.showQuickPick(
    related.map(({ route, relationship }) => routeItem(route, relationship)),
    { placeHolder: 'Open an associated route', matchOnDetail: true },
  );
  return pick ? service.openSource(pick.route.source, ready.snapshot) : false;
}

async function findRouteByUrl(service: AnalysisService): Promise<boolean> {
  const ready = await readyAnalysis(service);
  if (!ready) return false;
  const input = await vscode.window.showInputBox({
    title: 'Find Route by URL',
    prompt: 'Enter a project URL or pathname',
    placeHolder: '/dashboard/users/42',
    validateInput: (value) =>
      urlPath(value) === null
        ? 'Enter a pathname starting with / or an HTTP(S) URL.'
        : undefined,
  });
  const pathname = input === undefined ? null : urlPath(input);
  if (pathname === null) return false;
  const matches = new RouteMatcher(ready.analysis.routes).match(pathname);
  if (!matches.length) {
    void vscode.window.showInformationMessage(
      `No App Router entry matches ${pathname}.`,
    );
    return false;
  }
  const pick = await vscode.window.showQuickPick(
    matches.map(({ route, parameters }) =>
      routeItem(
        route,
        parameters
          .map(
            ({ name, value }) =>
              `${name} = ${Array.isArray(value) ? value.join('/') || '(empty)' : value}`,
          )
          .join(', '),
      ),
    ),
    {
      placeHolder:
        matches.length > 1
          ? 'Multiple entries match. Select a source file.'
          : 'Open the matching route',
      matchOnDetail: true,
    },
  );
  return pick ? service.openSource(pick.route.source, ready.snapshot) : false;
}

export async function findLinksToRoute(
  service: AnalysisService,
  argument?: unknown,
): Promise<boolean> {
  const ready = await readyAnalysis(service);
  if (!ready) return false;
  const { project, analysis, snapshot } = ready;
  let route: Route | undefined;
  if (argument !== undefined) {
    if (
      !argument ||
      typeof argument !== 'object' ||
      !('routeId' in argument) ||
      !('snapshot' in argument)
    )
      return false;
    const message = parseClientMessage({
      type: 'findRouteLinks',
      routeId: argument.routeId,
      snapshot: argument.snapshot,
    });
    if (message?.type !== 'findRouteLinks') return false;
    route = service.route(message.routeId, message.snapshot);
    if (!route) return false;
  } else {
    const active = vscode.window.activeTextEditor?.document.uri;
    const current =
      active?.scheme === 'file'
        ? service.route(relativePath(project.root, active.fsPath), snapshot)
        : undefined;
    const candidates = analysis.routes.filter(isPrimaryRoute);
    if (current && isPrimaryRoute(current)) route = current;
    else if (candidates.length) {
      const pick = await vscode.window.showQuickPick(
        candidates.map((candidate) => routeItem(candidate)),
        {
          placeHolder: 'Select the destination route',
          matchOnDetail: true,
        },
      );
      route = pick?.route;
      if (!route) return false;
    }
  }
  if (!route || !isPrimaryRoute(route)) {
    void vscode.window.showInformationMessage(
      'Select a route with a public URL pattern to find its links.',
    );
    return false;
  }
  const routeId = route.id;
  const pattern = route.urlPattern;
  if (!service.route(routeId, snapshot)) return false;

  const links = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'RouteLens: Finding route links',
      cancellable: true,
    },
    async (_, token) => {
      const controller = new AbortController();
      const cancellation = token.onCancellationRequested(() =>
        controller.abort(),
      );
      try {
        if (token.isCancellationRequested) return undefined;
        return await service.findLinks(routeId, snapshot, controller.signal);
      } catch {
        if (!controller.signal.aborted)
          void vscode.window.showWarningMessage(
            'RouteLens could not finish searching the project for links.',
          );
        return undefined;
      } finally {
        cancellation.dispose();
      }
    },
  );

  if (!links || !service.route(routeId, snapshot)) return false;
  if (!links.length) {
    void vscode.window.showInformationMessage(
      `No local links or pathname literals found for ${pattern}.`,
    );
    return false;
  }
  const pick = await vscode.window.showQuickPick(
    links.map((link) => ({
      label: link.kind,
      description: [
        link.confidence === 'possible' ? 'Possible match' : '',
        'path' in link.target ? link.target.path : link.target.label,
      ]
        .filter(Boolean)
        .join(' · '),
      detail: `${link.source.path}:${link.source.line}:${link.source.column}`,
      link,
    })),
    {
      title: `Links to ${pattern}`,
      placeHolder: 'Open a navigation reference',
      matchOnDescription: true,
      matchOnDetail: true,
    },
  );
  return pick ? service.openSource(pick.link.source, snapshot) : false;
}

export function registerNavigation(
  service: AnalysisService,
): vscode.Disposable {
  return vscode.Disposable.from(
    vscode.commands.registerCommand(
      'routelens.findRoutesForFile',
      (argument: unknown) => findRoutesForFile(service, argument),
    ),
    vscode.commands.registerCommand('routelens.findRouteByUrl', () =>
      findRouteByUrl(service),
    ),
    vscode.commands.registerCommand(
      'routelens.findRouteLinks',
      (argument: unknown) => findLinksToRoute(service, argument),
    ),
  );
}
