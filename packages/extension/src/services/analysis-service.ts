import { randomUUID } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { basename } from 'node:path';
import * as vscode from 'vscode';
import {
  discoverProjects,
  inspectDependencies,
  isAnalysisFile,
  isIgnoredDirectory,
  isInside,
  isPrimaryRoute,
  relativePath,
  ProjectAnalyzer,
  resolveProjectFile,
  RouteLinkIndex,
} from '@routelens/core';
import type { RouteLink } from '@routelens/core';
import type {
  Analysis,
  Project,
  Route,
  SourceLocation,
} from '@routelens/core/model';
import type { InspectorState, ProjectChoice } from '@routelens/core/protocol';

function sourceKey(source: SourceLocation): string {
  return JSON.stringify([source.path, source.line, source.column]);
}

function workspaceRoots(): string[] {
  return (vscode.workspace.workspaceFolders ?? [])
    .filter((folder) => folder.uri.scheme === 'file')
    .map((folder) => folder.uri.fsPath);
}

function collectSources(analysis: Analysis): Set<string> {
  return new Set(
    [
      ...analysis.metadata.map(({ source }) => source),
      ...analysis.files.map(({ source }) => source),
      ...analysis.routes.flatMap((route) =>
        route.methods.map(({ source }) => source),
      ),
      ...analysis.observations.map(({ source }) => source),
      ...analysis.diagnostics.map(({ source }) => source),
    ].map(sourceKey),
  );
}

export class AnalysisService implements vscode.Disposable {
  private readonly analyzer = new ProjectAnalyzer();
  private readonly linkIndex = new RouteLinkIndex();
  private readonly emitter = new vscode.EventEmitter<InspectorState>();
  private readonly subscriptions: vscode.Disposable[] = [];
  private byId = new Map<string, Project>();
  private selectedProjectId: string | null = null;
  private sources = new Set<string>();
  private routes = new Map<string, Route>();
  private controller?: AbortController;
  private running?: Promise<void>;
  private appWatcher?: vscode.FileSystemWatcher;
  private watchedRoot?: string;
  private timer?: NodeJS.Timeout;
  private pendingDiscovery = true;
  private disposed = false;
  private version = 0;

  state: InspectorState = {
    status: 'loading',
    projects: [],
    selectedProjectId: null,
  };
  readonly onDidChange = this.emitter.event;

  constructor() {
    const metadata = vscode.workspace.createFileSystemWatcher(
      '**/{package.json,next.config.js,next.config.mjs,next.config.ts,app,src}',
    );
    const onMetadata = (uri: vscode.Uri, structural: boolean) => {
      if (
        uri.scheme !== 'file' ||
        (!structural && !isAnalysisFile(basename(uri.fsPath)))
      )
        return;
      for (const root of workspaceRoots()) {
        if (!isInside(root, uri.fsPath)) continue;
        const parts = relativePath(root, uri.fsPath).split('/');
        if (parts.some(isIgnoredDirectory)) continue;
        const active = this.selectedProject;
        if (
          active?.appDir &&
          isInside(
            vscode.Uri.joinPath(vscode.Uri.file(active.root), active.appDir)
              .fsPath,
            uri.fsPath,
          ) &&
          parts.at(-1) !== active.appDir.split('/').at(-1)
        )
          continue;
        this.schedule(true);
        break;
      }
    };
    this.subscriptions.push(
      metadata,
      metadata.onDidCreate((uri) => onMetadata(uri, true)),
      metadata.onDidChange((uri) => onMetadata(uri, false)),
      metadata.onDidDelete((uri) => onMetadata(uri, true)),
      vscode.workspace.onDidChangeWorkspaceFolders(() => this.schedule(true)),
    );
  }

  get selectedProject(): Project | undefined {
    return this.selectedProjectId
      ? this.byId.get(this.selectedProjectId)
      : undefined;
  }

  ensure(): Promise<void> {
    return this.running ?? this.refresh();
  }

  refresh(discover = true): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.pendingDiscovery ||= discover;
    clearTimeout(this.timer);
    this.controller?.abort();
    const controller = new AbortController();
    const snapshot = ++this.version;
    this.controller = controller;
    this.running = this.run(
      this.pendingDiscovery,
      snapshot,
      controller.signal,
    ).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      const message =
        code === 'EACCES' || code === 'EPERM'
          ? 'RouteLens could not read the project. Check the workspace file permissions and refresh.'
          : 'RouteLens could not complete the analysis. Check that the project is available and refresh.';
      this.publish({ status: 'error', message, ...this.baseState() });
    });
    return this.running;
  }

  async selectProject(id: string): Promise<void> {
    if (!vscode.workspace.isTrusted || !this.byId.has(id)) return;
    this.selectedProjectId = id;
    this.publish({ status: 'loading', ...this.baseState() });
    await this.refresh(false);
  }

  route(id: string, snapshot?: number): Route | undefined {
    if (
      this.state.status !== 'ready' ||
      (snapshot !== undefined && snapshot !== this.state.snapshot)
    )
      return undefined;
    return this.routes.get(id);
  }

  private async inspectionOptions(
    routeId: string,
    snapshot: number,
    signal: AbortSignal,
  ) {
    const project = this.selectedProject;
    const route = this.route(routeId, snapshot);
    const { state } = this;
    if (
      !vscode.workspace.isTrusted ||
      !project ||
      !route ||
      state.status !== 'ready'
    )
      return undefined;
    if (relativePath(project.root, await realpath(project.root)) !== '')
      return undefined;
    const edited = new Map(
      vscode.workspace.textDocuments
        .filter(
          (doc) =>
            doc.isDirty &&
            doc.uri.scheme === 'file' &&
            isInside(project.root, doc.uri.fsPath),
        )
        .map((doc) => [relativePath(project.root, doc.uri.fsPath), doc]),
    );
    return {
      editedText: (path: string) => edited.get(path)?.getText(),
      projectRoot: project.root,
      excludedRoots: [...this.byId.values()]
        .filter(
          (candidate) =>
            candidate !== project && isInside(project.root, candidate.root),
        )
        .map(({ root }) => root),
      route,
      routes: state.analysis.routes,
      signal,
    };
  }

  async dependencies(routeId: string, snapshot: number, signal: AbortSignal) {
    const options = await this.inspectionOptions(routeId, snapshot, signal);
    if (
      !options ||
      (options.route.kind === 'handler' && !isPrimaryRoute(options.route))
    )
      return;
    const result = await inspectDependencies(options);
    if (signal.aborted || !this.route(routeId, snapshot)) return;
    for (const entry of result.modules) {
      this.sources.add(sourceKey(entry.source));
      for (const edge of entry.imports)
        this.sources.add(sourceKey(edge.source));
    }
    for (const request of result.consumers)
      this.sources.add(sourceKey(request.source));
    return result;
  }

  async findLinks(
    routeId: string,
    snapshot: number,
    signal: AbortSignal,
  ): Promise<RouteLink[] | undefined> {
    const options = await this.inspectionOptions(routeId, snapshot, signal);
    if (!options || !isPrimaryRoute(options.route)) return;
    const links = await this.linkIndex.find(options);
    if (signal.aborted || !this.route(routeId, snapshot)) return undefined;
    for (const { source } of links) this.sources.add(sourceKey(source));
    return links;
  }

  openSource(source: SourceLocation, snapshot: number): Promise<boolean> {
    return this.sources.has(sourceKey(source))
      ? this.openProjectSource(source, snapshot)
      : Promise.resolve(false);
  }

  private async openProjectSource(
    source: SourceLocation,
    snapshot: number,
  ): Promise<boolean> {
    const project = this.selectedProject;
    if (
      !vscode.workspace.isTrusted ||
      !project ||
      this.state.status !== 'ready' ||
      snapshot !== this.state.snapshot
    )
      return false;
    try {
      if (relativePath(project.root, await realpath(project.root)) !== '')
        return false;
      const file = await resolveProjectFile(project.root, source.path);
      if (
        this.state.status !== 'ready' ||
        snapshot !== this.state.snapshot ||
        this.selectedProject !== project
      )
        return false;
      if (!file) {
        void vscode.window.showWarningMessage(
          'RouteLens source is unavailable. Refresh to update the route list.',
        );
        return false;
      }
      const location = new vscode.Position(source.line - 1, source.column - 1);
      await vscode.window.showTextDocument(vscode.Uri.file(file), {
        preview: true,
        selection: new vscode.Range(location, location),
      });
      return true;
    } catch {
      void vscode.window.showWarningMessage(
        'RouteLens could not open the selected source file.',
      );
      return false;
    }
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.timer);
    this.controller?.abort();
    this.appWatcher?.dispose();
    for (const subscription of this.subscriptions) subscription.dispose();
    this.emitter.dispose();
  }

  private async run(
    discover: boolean,
    snapshot: number,
    signal: AbortSignal,
  ): Promise<void> {
    if (!vscode.workspace.isTrusted) {
      this.publish({
        status: 'unsupported',
        message: 'Trust the workspace to inspect local projects.',
        ...this.baseState(),
      });
      return;
    }
    if (discover) {
      const projects = await discoverProjects(workspaceRoots(), signal);
      signal.throwIfAborted();
      this.pendingDiscovery = false;
      const previousIds = new Map(
        [...this.byId].map(([id, project]) => [project.root, id]),
      );
      this.byId = new Map(
        projects.map((project) => [
          previousIds.get(project.root) ?? randomUUID(),
          project,
        ]),
      );
      if (!this.selectedProjectId || !this.byId.has(this.selectedProjectId)) {
        this.selectedProjectId =
          projects.length === 1
            ? (this.byId.keys().next().value ?? null)
            : null;
      }
    }

    const project = this.selectedProject;
    this.watchApp(project);
    const base = this.baseState();
    if (!this.byId.size) {
      this.publish({
        status: 'unsupported',
        message:
          'Open a local Next.js App Router project or a workspace containing one.',
        ...base,
      });
    } else if (!project) {
      this.publish({ status: 'select-project', ...base });
    } else if (!project.appDir) {
      this.publish({
        status: 'unsupported',
        message: 'This Next.js project has no app/ or src/app/ directory.',
        ...base,
      });
    } else {
      if (relativePath(project.root, await realpath(project.root)) !== '') {
        throw new Error('Project root changed during inspection.');
      }
      const analysis = await this.analyzer.analyze(project, signal);
      signal.throwIfAborted();
      this.publish({ status: 'ready', snapshot, analysis, ...base });
    }
  }

  private baseState(): {
    projects: ProjectChoice[];
    selectedProjectId: string | null;
  } {
    return {
      projects: [...this.byId].map(([id, project]) => {
        const folder = (vscode.workspace.workspaceFolders ?? [])
          .filter(
            ({ uri }) =>
              uri.scheme === 'file' && isInside(uri.fsPath, project.root),
          )
          .sort((a, b) => b.uri.fsPath.length - a.uri.fsPath.length)[0];
        const location = folder
          ? [folder.name, relativePath(folder.uri.fsPath, project.root)]
              .filter(Boolean)
              .join('/')
          : basename(project.root);
        return { id, name: project.name, appDir: project.appDir, location };
      }),
      selectedProjectId: this.selectedProjectId,
    };
  }

  private publish(state: InspectorState): void {
    this.state = state;
    this.sources =
      state.status === 'ready' ? collectSources(state.analysis) : new Set();
    this.routes =
      state.status === 'ready'
        ? new Map(state.analysis.routes.map((route) => [route.id, route]))
        : new Map();
    this.emitter.fire(state);
  }

  private schedule(discover: boolean): void {
    if (this.disposed) return;
    this.pendingDiscovery ||= discover;
    this.controller?.abort();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.refresh(false);
    }, 200);
  }

  private watchApp(project: Project | undefined): void {
    const root = project?.appDir
      ? vscode.Uri.joinPath(vscode.Uri.file(project.root), project.appDir)
      : undefined;
    if (root?.fsPath === this.watchedRoot) return;
    this.appWatcher?.dispose();
    this.watchedRoot = root?.fsPath;
    this.appWatcher = root
      ? vscode.workspace.createFileSystemWatcher(
          new vscode.RelativePattern(root, '**/*'),
        )
      : undefined;
    const handle = (uri: vscode.Uri, structural: boolean) => {
      if (!root || uri.scheme !== 'file' || !isInside(root.fsPath, uri.fsPath))
        return;
      const parts = relativePath(root.fsPath, uri.fsPath).split('/');
      if (parts.some((part) => /^[_.]/u.test(part) || part === 'node_modules'))
        return;
      if (structural || isAnalysisFile(basename(uri.fsPath)))
        this.schedule(false);
    };
    this.appWatcher?.onDidCreate((uri) => handle(uri, true));
    this.appWatcher?.onDidChange((uri) => handle(uri, false));
    this.appWatcher?.onDidDelete((uri) => handle(uri, true));
  }
}
