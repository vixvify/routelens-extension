import { useDeferredValue, useMemo, useState } from 'react';
import { httpMethods } from '@routelens/core/model';
import type { Analysis } from '@routelens/core/model';
import { Empty, Pagination } from '../../components/shared';
import type { OpenSource, SelectRoute } from '../../components/shared';
import { apiEntries } from './api-data';
import { slicePage } from './route-data';
import { RouteDetails } from './route-details';

export function ApiInspector({
  analysis,
  onSelect,
  onOpen,
}: {
  analysis: Analysis;
  onSelect: SelectRoute;
  onOpen: OpenSource;
}) {
  const [query, setQuery] = useState('');
  const [method, setMethod] = useState('');
  const [pattern, setPattern] = useState('');
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState('');
  const deferredQuery = useDeferredValue(query);
  const entries = useMemo(
    () => apiEntries(analysis.routes, deferredQuery, method, pattern),
    [analysis.routes, deferredQuery, method, pattern],
  );
  const { visible, currentPage } = slicePage(entries, page, 80);
  const active = entries.find(({ key }) => key === selection);

  return (
    <div>
      <header className="section-heading">
        <h2>API Inspector</h2>
      </header>
      <div className="toolbar">
        <input
          type="search"
          aria-label="Search endpoints"
          placeholder="Endpoint, parameter, or file:line"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
          }}
        />
        <select
          aria-label="Filter HTTP method"
          value={method}
          onChange={(event) => {
            setMethod(event.target.value);
            setPage(0);
          }}
        >
          <option value="">All methods</option>
          {httpMethods.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter endpoint parameters"
          value={pattern}
          onChange={(event) => {
            setPattern(event.target.value);
            setPage(0);
          }}
        >
          <option value="">All URL patterns</option>
          <option value="static">Static patterns</option>
          <option value="dynamic">Dynamic patterns</option>
        </select>
      </div>
      <div className="split">
        <section
          className="panel result-pane"
          aria-label="Explicit HTTP exports"
        >
          {visible.length ? (
            <>
              <div className="endpoint-columns" aria-hidden="true">
                <span>Explicit method</span>
                <span>Endpoint</span>
              </div>
              <ul className="result-list">
                {visible.map(({ key, route, method: entryMethod }) => (
                  <li
                    key={key}
                    className={`route-row ${key === active?.key ? 'chosen' : ''}`}
                  >
                    <button
                      type="button"
                      className="endpoint-entry"
                      aria-pressed={key === active?.key}
                      onClick={() => {
                        setSelection(key);
                        onSelect(route);
                      }}
                    >
                      <span className={entryMethod ? 'method' : 'muted'}>
                        {entryMethod?.name ?? 'Unresolved'}
                      </span>
                      <code>{route.urlPattern ?? route.directory}</code>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <Empty
              title={
                query || method || pattern
                  ? 'No matching endpoints'
                  : 'No route handlers found'
              }
            >
              {query || method || pattern
                ? 'Adjust the search or filters.'
                : undefined}
            </Empty>
          )}
          <Pagination
            count={entries.length}
            size={80}
            page={currentPage}
            onPage={setPage}
          />
        </section>
        <RouteDetails
          key={active?.key}
          route={active?.route}
          focusMethod={active?.method ?? null}
          analysis={analysis}
          onOpen={onOpen}
        />
      </div>
    </div>
  );
}
