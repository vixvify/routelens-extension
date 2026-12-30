import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { HostMessage, InspectorState } from '@routelens/core/protocol';
import { send } from './vscode';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('RouteLens mount point is missing.');

function InspectorApp() {
  const [state, setState] = useState<InspectorState>({
    status: 'loading',
    projects: [],
    selectedProjectId: null,
  });
  useEffect(() => {
    const receive = (event: MessageEvent<HostMessage>) => {
      if (event.data.type !== 'routeSelected') setState(event.data.state);
    };
    window.addEventListener('message', receive);
    send({ type: 'ready' });
    return () => window.removeEventListener('message', receive);
  }, []);
  return (
    <main className="p-8">
      <h1 className="text-2xl font-semibold">RouteLens</h1>
      <div className="flex gap-3 py-3">
        {state.projects.length > 0 && (
          <select
            aria-label="Next.js project"
            value={state.selectedProjectId ?? ''}
            onChange={(event) => {
              send({ type: 'selectProject', projectId: event.target.value });
            }}
          >
            <option value="" disabled>
              Select a project
            </option>
            {state.projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name} ({project.location})
              </option>
            ))}
          </select>
        )}
        <button type="button" onClick={() => send({ type: 'refresh' })}>
          Refresh
        </button>
      </div>
      {state.status === 'loading' && <p role="status">Analyzing routes…</p>}
      {state.status === 'select-project' && <p>Select a Next.js project.</p>}
      {(state.status === 'error' || state.status === 'unsupported') && (
        <p>{state.message}</p>
      )}
      {state.status === 'ready' && (
        <ul>
          {state.analysis.routes.map((route) => (
            <li key={route.id}>
              <button
                type="button"
                onClick={() =>
                  send({
                    type: 'openSource',
                    source: route.source,
                    snapshot: state.snapshot,
                  })
                }
              >
                <code>{route.urlPattern ?? route.directory}</code> ·{' '}
                {route.source.path}
              </button>
            </li>
          ))}
          {!state.analysis.routes.length && <li>No routes found.</li>}
        </ul>
      )}
    </main>
  );
}

createRoot(root).render(<InspectorApp />);
