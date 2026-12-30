import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@xyflow/react/dist/style.css';
import type { Route, SourceLocation } from '@routelens/core/model';
import type { HostMessage, InspectorState } from '@routelens/core/protocol';
import { Empty } from './components/shared';
import { Diagnostics } from './features/diagnostics';
import { RouteGraph } from './features/graph/route-graph';
import { Overview } from './features/overview';
import { ApiInspector } from './features/routes/api-inspector';
import { Explorer } from './features/routes/explorer';
import { readView, saveView, send } from './vscode';
import './styles.css';

const views = {
  overview: 'Overview',
  routes: 'Route Explorer',
  graph: 'Route Graph',
  api: 'API Inspector',
  diagnostics: 'Diagnostics',
} as const;
type View = keyof typeof views;

function initialView(): View {
  const previous = readView();
  return previous && Object.hasOwn(views, previous)
    ? (previous as View)
    : 'overview';
}

function InspectorApp() {
  const [state, setState] = useState<InspectorState>({
    status: 'loading',
    projects: [],
    selectedProjectId: null,
  });
  const [view, setView] = useState<View>(initialView);
  const [routeId, setRouteId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const go = (next: View) => {
    setView(next);
    saveView(next);
  };

  useEffect(() => {
    const receive = (event: MessageEvent<HostMessage>) => {
      const message = event.data;
      if (message?.type === 'routeSelected') {
        setRouteId(message.routeId);
        go('routes');
      } else if (
        message?.type === 'initialAnalysis' ||
        message?.type === 'analysisUpdated'
      ) {
        setState(message.state);
        setRouteId(message.routeId);
        if (
          message.type === 'initialAnalysis' &&
          message.routeId &&
          !readView()
        )
          go('routes');
        setRefreshing(false);
      } else if (message?.type === 'analysisError') {
        setState(message.state);
        setRefreshing(false);
      }
    };
    window.addEventListener('message', receive);
    send({ type: 'ready' });
    return () => window.removeEventListener('message', receive);
  }, []);

  function body() {
    if (state.status === 'loading')
      return (
        <div role="status">
          <Empty title="Analyzing App Router files" />
        </div>
      );
    if (state.status === 'select-project')
      return (
        <Empty title="Choose a project">
          Use the project selector to inspect one App Router project.
        </Empty>
      );
    if (state.status === 'unsupported')
      return (
        <Empty title="No App Router project selected">{state.message}</Empty>
      );
    if (state.status === 'error')
      return (
        <div role="alert">
          <Empty title="Analysis failed">{state.message}</Empty>
        </div>
      );
    if (state.status !== 'ready') return null;

    const { analysis, snapshot } = state;
    const selected = analysis.routes.find(({ id }) => id === routeId);
    const onSelect = (route: Route) => {
      setRouteId(route.id);
      send({ type: 'selectRoute', routeId: route.id, snapshot });
    };
    const onOpen = (source: SourceLocation) =>
      send({ type: 'openSource', source, snapshot });
    const props = { analysis, selected, onSelect, onOpen };
    return (
      <div key={state.selectedProjectId ?? analysis.project.name}>
        {view === 'overview' && (
          <Overview
            analysis={analysis}
            onDiagnostics={() => go('diagnostics')}
          />
        )}
        {view === 'routes' && <Explorer {...props} />}
        {view === 'graph' && (
          <RouteGraph
            {...props}
            onInspect={(route) => {
              onSelect(route);
              go('routes');
            }}
          />
        )}
        {view === 'api' && <ApiInspector {...props} />}
        {view === 'diagnostics' && (
          <Diagnostics
            analysis={analysis}
            onOpen={onOpen}
            onSelect={(route) => {
              onSelect(route);
              go('routes');
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="inspector">
      <header className="shell-header">
        <div className="shell-inner">
          <div className="shell-top">
            <div className="brand">
              <span className="route-mark" aria-hidden="true">
                <i />
              </span>
              <h1>RouteLens</h1>
            </div>
            <div className="project-controls">
              {state.projects.length > 0 && (
                <select
                  aria-label="Next.js project"
                  value={state.selectedProjectId ?? ''}
                  onChange={(event) => {
                    send({
                      type: 'selectProject',
                      projectId: event.target.value,
                    });
                  }}
                >
                  <option value="" disabled>
                    Select a project
                  </option>
                  {state.projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                      {state.projects.length > 1
                        ? ` (${project.location})`
                        : ''}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                className="primary"
                disabled={refreshing || state.status === 'loading'}
                onClick={() => {
                  setRefreshing(true);
                  send({ type: 'refresh' });
                }}
              >
                {refreshing ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
          </div>
          <nav aria-label="Inspector views" className="navigation">
            {(Object.keys(views) as View[]).map((key) => (
              <button
                type="button"
                key={key}
                aria-current={key === view ? 'page' : undefined}
                onClick={() => go(key)}
              >
                {views[key]}
              </button>
            ))}
          </nav>
        </div>
      </header>
      <main className="content">{body()}</main>
    </div>
  );
}

const mount = document.getElementById('root');
if (!mount) throw new Error('RouteLens mount point is missing.');
createRoot(mount).render(<InspectorApp />);
