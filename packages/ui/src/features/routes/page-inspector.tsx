import { Icon, Pattern } from '../../components/visuals';
import { useDeferredValue, useMemo, useState } from 'react';
import type { Analysis, Route } from '@routelens/core/model';
import { Empty, Pagination } from '../../components/shared';
import type { OpenSource, SelectRoute } from '../../components/shared';
import { pageEntries, pagePattern, slicePage } from './route-data';
import { RouteDetails } from './route-details';

export function PageInspector({
  analysis,
  selected,
  onSelect,
  onOpen,
  snapshot,
}: {
  analysis: Analysis;
  selected?: Route;
  onSelect: SelectRoute;
  onOpen: OpenSource;
  snapshot: number;
}) {
  const [query, setQuery] = useState('');
  const [pattern, setPattern] = useState('');
  const [page, setPage] = useState(0);
  const deferredQuery = useDeferredValue(query);
  const entries = useMemo(
    () => pageEntries(analysis.routes, deferredQuery, pattern),
    [analysis.routes, deferredQuery, pattern],
  );
  const { visible, currentPage } = slicePage(entries, page, 80);
  const active =
    visible.find((route) => route.id === selected?.id) ?? visible[0];

  return (
    <div>
      <div className="toolbar">
        <input
          type="search"
          aria-label="Search pages"
          placeholder="Page URL, parameter, or source"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
          }}
        />
        <select
          aria-label="Filter page patterns"
          value={pattern}
          onChange={(event) => {
            setPattern(event.target.value);
            setPage(0);
          }}
        >
          <option value="">All page patterns</option>
          <option value="Static">Static</option>
          <option value="Dynamic">Dynamic</option>
          <option value="Slot">Named slot</option>
          <option value="Interception">Interception</option>
          <option value="Unresolved">Unresolved</option>
        </select>
      </div>
      <div className="split">
        <section className="panel result-pane" aria-label="App Router pages">
          {visible.length ? (
            <>
              <div className="catalog-columns" aria-hidden="true">
                <span>Pattern</span>
                <span>Page</span>
              </div>
              <ul className="result-list">
                {visible.map((route) => (
                  <li
                    key={route.id}
                    className={`route-row ${active?.id === route.id ? 'chosen' : ''}`}
                  >
                    <button
                      type="button"
                      className="catalog-entry"
                      aria-pressed={active?.id === route.id}
                      onClick={() => onSelect(route)}
                    >
                      <span className="page-type">
                        <Icon
                          name={route.parameters.length ? 'dynamic' : 'static'}
                          size={15}
                        />
                        {pagePattern(route)}
                      </span>
                      <Pattern path={route.urlPattern ?? route.directory} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <Empty
              title={query || pattern ? 'No matching pages' : 'No pages found'}
            >
              {query || pattern ? 'Adjust the search or filter.' : undefined}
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
          key={active?.id}
          route={active}
          analysis={analysis}
          onOpen={onOpen}
          snapshot={snapshot}
          emptyTitle="Select a page"
        />
      </div>
    </div>
  );
}
