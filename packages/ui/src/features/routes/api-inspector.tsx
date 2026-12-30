import { useDeferredValue, useMemo, useState } from 'react';
import { httpMethods } from '@routelens/core/model';
import type { Analysis, Route } from '@routelens/core/model';
import { Empty, Pagination } from '../../components/shared';
import type { OpenSource, SelectRoute } from '../../components/shared';
import { RouteDetails } from './route-details';
import { RouteRow } from './explorer';
import { byUrl, matchesQuery, slicePage } from './route-data';

export function ApiInspector({
  analysis,
  selected,
  onSelect,
  onOpen,
}: {
  analysis: Analysis;
  selected?: Route;
  onSelect: SelectRoute;
  onOpen: OpenSource;
}) {
  const [query, setQuery] = useState('');
  const [method, setMethod] = useState('');
  const [pattern, setPattern] = useState('');
  const [page, setPage] = useState(0);
  const deferredQuery = useDeferredValue(query);
  const handlers = useMemo(
    () =>
      analysis.routes
        .filter(
          (route) =>
            route.kind === 'handler' &&
            matchesQuery(route, deferredQuery) &&
            (!method || route.methods.some(({ name }) => name === method)) &&
            (!pattern ||
              (pattern === 'dynamic'
                ? route.parameters.length > 0
                : route.urlPattern !== null && !route.parameters.length)),
        )
        .sort(byUrl),
    [analysis.routes, deferredQuery, method, pattern],
  );
  const { visible, currentPage } = slicePage(handlers, page, 80);
  return (
    <div>
      <header className="section-heading">
        <h2>API Inspector</h2>
        <p>
          Search route handlers by endpoint, parameter, file path, or export
          location.
        </p>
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
          <option value="">All HTTP methods</option>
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
        <section className="panel min-w-0" aria-label="Endpoints">
          {visible.length ? (
            <ul className="result-list">
              {visible.map((route) => (
                <RouteRow
                  key={route.id}
                  route={route}
                  selected={selected?.id === route.id}
                  onSelect={onSelect}
                  onOpen={onOpen}
                />
              ))}
            </ul>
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
                : 'RouteLens discovers endpoints defined in App Router route files.'}
            </Empty>
          )}
          <Pagination
            count={handlers.length}
            size={80}
            page={currentPage}
            onPage={setPage}
          />
        </section>
        <RouteDetails
          route={selected?.kind === 'handler' ? selected : undefined}
          analysis={analysis}
          onOpen={onOpen}
        />
      </div>
    </div>
  );
}
