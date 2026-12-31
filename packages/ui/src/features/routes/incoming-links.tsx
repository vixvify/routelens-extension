import { useEffect, useState } from 'react';
import type { Route } from '@routelens/core/model';
import type { HostMessage, LinkResult } from '@routelens/core/protocol';
import { Pagination } from '../../components/shared';
import type { OpenSource } from '../../components/shared';
import { send } from '../../vscode';
import { slicePage } from './route-data';

export function IncomingLinks({
  route,
  snapshot,
  onOpen,
}: {
  route: Route;
  snapshot: number;
  onOpen: OpenSource;
}) {
  const [links, setLinks] = useState<LinkResult['links']>();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const routeId = route.id;
  useEffect(() => {
    function receive({ data }: MessageEvent<HostMessage>) {
      if (
        data?.type === 'routeLinks' &&
        data.snapshot === snapshot &&
        data.routeId === routeId
      )
        setLinks(data.links);
    }
    window.addEventListener('message', receive);
    send({ type: 'findRouteLinks', routeId, snapshot });
    return () => window.removeEventListener('message', receive);
  }, [snapshot, routeId, revision]);
  if (links === undefined)
    return <section role="status">Searching project files…</section>;
  const filtered = (links ?? []).filter((link) =>
    [
      link.kind,
      link.source.path,
      link.confidence,
      'path' in link.target ? link.target.path : link.target.label,
    ]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const { visible, currentPage } = slicePage(filtered, page, 30);
  return (
    <section className="references">
      <div className="reference-bar">
        <strong role="status">
          {links === null
            ? 'Search unavailable'
            : `${links.length} ${links.length === 1 ? 'reference' : 'references'}`}
        </strong>
        <button
          className="text-button"
          onClick={() => {
            setLinks(undefined);
            setRevision(revision + 1);
            setPage(0);
          }}
        >
          Rescan
        </button>
      </div>
      {route.kind === 'handler' && (
        <p className="muted">
          All references to this endpoint, across HTTP methods.
        </p>
      )}
      {!links ? (
        <p>Refresh the project and retry.</p>
      ) : !links.length ? (
        <p>
          No local path found. Check the selected project or look for URLs built
          at runtime.
        </p>
      ) : (
        <>
          <input
            type="search"
            aria-label="Filter links"
            placeholder="Filter by file, call or path"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
          {links.some((l) => l.confidence === 'possible') && (
            <p className="muted">
              Possible matches include templates, conditional paths and
              unverified literals.
            </p>
          )}
          {!filtered.length && <p>No results for this filter.</p>}
          <ul>
            {visible.map(({ source, kind, confidence, target }, i) => (
              <li key={i}>
                <button
                  title={'Open ' + source.path + ' at line ' + source.line}
                  onClick={() => onOpen(source)}
                >
                  <span>
                    <strong>{kind}</strong>
                    {confidence === 'possible' && <em>Possible</em>}{' '}
                    <code>{'path' in target ? target.path : target.label}</code>
                  </span>
                  <code>
                    {source.path}:{source.line}:{source.column}
                  </code>
                </button>
              </li>
            ))}
          </ul>
          <Pagination
            count={filtered.length}
            page={currentPage}
            size={30}
            onPage={setPage}
          />
        </>
      )}
    </section>
  );
}
