import { useEffect, useState } from 'react';
import type { Dependencies } from '@routelens/core';
import type { Method, Route } from '@routelens/core/model';
import type { HostMessage } from '@routelens/core/protocol';
import { SourceLink } from '../../components/shared';
import type { OpenSource } from '../../components/shared';
import { send } from '../../vscode';
import { DependencyGraph, labels } from './dependency-graph';

export function DependencyInspector({
  route,
  routes,
  snapshot,
  method,
  onOpen,
}: {
  route: Route;
  routes: Route[];
  snapshot: number;
  method?: Method | null;
  onOpen: OpenSource;
}) {
  const [data, setData] = useState<Dependencies | null>();
  const [revision, setRevision] = useState(0);
  const [client, setClient] = useState(false);
  const [graph, setGraph] = useState(false);
  const [limit, setLimit] = useState(30);
  const [filter, setFilter] = useState('');
  const id = route.id;
  useEffect(() => {
    function receive({ data }: MessageEvent<HostMessage>) {
      if (
        data?.type === 'dependencies' &&
        data.snapshot === snapshot &&
        data.routeId === id
      )
        setData(data.result);
    }
    window.addEventListener('message', receive);
    send({ type: 'inspectDependencies', routeId: id, snapshot });
    return () => window.removeEventListener('message', receive);
  }, [id, snapshot, revision]);
  if (data === undefined)
    return (
      <section role="status">
        {route.kind === 'page'
          ? 'Following local imports…'
          : 'Searching project files for requests…'}
      </section>
    );
  const rescan = (
    <button
      className="text-button"
      onClick={() => {
        setData(undefined);
        setRevision(revision + 1);
      }}
    >
      Rescan
    </button>
  );
  if (!data)
    return <section role="alert">Inspection unavailable. {rescan}</section>;
  const page = route.kind === 'page';
  const files = data.modules.filter(
    (file) =>
      (!client || ['client', 'inherited', 'shared'].includes(file.boundary)) &&
      file.source.path.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const requests = data.consumers.filter(
    (r) => !method || !r.method || method.name === r.method,
  );
  const byId = new Map(routes.map((r) => [r.id, r]));
  return (
    <section className="dependencies">
      <div className="reference-bar">
        <strong>
          {page
            ? 'Component dependencies'
            : `API consumers · ${requests.length}`}
        </strong>
        {rescan}
      </div>
      {data.partial && (
        <p className="muted">
          Partial results. Some files or imports could not be inspected.
        </p>
      )}
      {page && (
        <>
          <div className="dependency-tools">
            <button
              className="quiet-button"
              aria-pressed={client}
              onClick={() => setClient(!client)}
            >
              Client only
            </button>
            <button
              className="quiet-button"
              disabled={!files.length}
              onClick={() => setGraph(true)}
            >
              Open graph
            </button>
          </div>
          <p className="muted">
            {client
              ? 'Client entries declare “use client”. Shared modules are also imported outside client branches.'
              : 'Page, layouts and local imports. Select a module to see import sites.'}
          </p>
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter modules"
            aria-label="Filter modules"
          />
          {!files.length && <p>No matching modules.</p>}
          <ul className="module-list">
            {files.slice(0, limit).map((file) => (
              <li key={file.source.path}>
                <details>
                  <summary>
                    <code>
                      {file.source.path.split('/').slice(-2).join('/')}
                    </code>
                    <span className={file.boundary}>
                      {labels[file.boundary]}
                    </span>
                  </summary>
                  <SourceLink source={file.source} onOpen={onOpen} />
                  {file.imports.map(({ source, path }, i) => (
                    <div key={i}>
                      ↳{' '}
                      <SourceLink source={source} onOpen={onOpen}>
                        {path} · line {source.line}
                      </SourceLink>
                    </div>
                  ))}
                </details>
              </li>
            ))}
          </ul>
          {limit < files.length && (
            <button
              className="text-button"
              onClick={() => setLimit(limit + 30)}
            >
              Show more modules
            </button>
          )}
          {graph && (
            <DependencyGraph
              modules={files}
              roots={data.roots}
              onClose={() => setGraph(false)}
              onOpen={onOpen}
            />
          )}
        </>
      )}
      {!page && (
        <p className="muted">
          Select a request to open its source. Listed pages import the file
          directly or through other modules.
        </p>
      )}
      {(!page || requests.length > 0) && (
        <div className="requests">
          {page && <h3>Local requests</h3>}
          {!requests.length && (
            <p>
              No matching {method?.name} fetch or Axios calls found. Check the
              selected method or use Find links to search for path literals.
            </p>
          )}
          <ul>
            {requests.slice(0, limit).map((r, index) => (
              <li key={index}>
                <div>
                  <span className="method" data-method={r.method}>
                    {r.method ?? 'Unknown method'}
                  </span>{' '}
                  {r.kind}{' '}
                  {r.possible && <span className="muted"> · Possible</span>}
                </div>
                <code>{r.target}</code>
                <SourceLink source={r.source} onOpen={onOpen} />
                {!page && !r.pages.length && (
                  <span className="muted">No page import traced</span>
                )}
                {r.pages.map((key) => {
                  const caller = byId.get(key);
                  return (
                    caller && (
                      <div key={key}>
                        ↳{' '}
                        <SourceLink source={caller.source} onOpen={onOpen}>
                          {caller.urlPattern ?? caller.directory}
                        </SourceLink>
                      </div>
                    )
                  );
                })}
              </li>
            ))}
          </ul>
          {requests.length > limit && (
            <button
              className="text-button"
              onClick={() => setLimit(limit + 30)}
            >
              Show more requests
            </button>
          )}
        </div>
      )}
    </section>
  );
}
