import { useDeferredValue, useMemo, useState } from 'react';
import type { Analysis, Route } from '@routelens/core/model';
import {
  Empty,
  Pagination,
  RouteKind,
  SourceLink,
} from '../../components/shared';
import type { OpenSource, SelectRoute } from '../../components/shared';
import { byUrl, matchesQuery, routeDirectories, slicePage } from './route-data';
import { RouteDetails } from './route-details';

interface Props {
  analysis: Analysis;
  selected?: Route;
  onSelect: SelectRoute;
  onOpen: OpenSource;
}

export function Explorer({ analysis, selected, onSelect, onOpen }: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('url');
  const [mode, setMode] = useState<'list' | 'tree'>('list');
  const [page, setPage] = useState(0);
  const deferredQuery = useDeferredValue(query);
  const filtered = useMemo(
    () =>
      analysis.routes
        .filter(
          (route) =>
            matchesQuery(route, deferredQuery) &&
            (filter === 'all' ||
              route.kind === filter ||
              (filter === 'dynamic' && route.parameters.length > 0) ||
              (filter === 'static' &&
                route.urlPattern !== null &&
                route.parameters.length === 0) ||
              (filter === 'advanced' &&
                (route.slots.length > 0 || route.interception !== null))),
        )
        .sort(
          sort === 'source'
            ? (a, b) => a.source.path.localeCompare(b.source.path)
            : sort === 'reverse'
              ? (a, b) => byUrl(b, a)
              : byUrl,
        ),
    [analysis.routes, deferredQuery, filter, sort],
  );
  const { visible, currentPage } = slicePage(filtered, page, 80);

  return (
    <div>
      <header className="section-heading">
        <h2>Route Explorer</h2>
        <p>
          Filter public patterns and browse the filesystem branches that define
          them.
        </p>
      </header>
      <div className="toolbar">
        <input
          type="search"
          aria-label="Search routes"
          placeholder="Search routes or source"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
          }}
        />
        <select
          aria-label="Filter route type"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            setPage(0);
          }}
        >
          <option value="all">All routes</option>
          <option value="page">Pages</option>
          <option value="handler">Route handlers</option>
          <option value="static">Static patterns</option>
          <option value="dynamic">Dynamic patterns</option>
          <option value="advanced">Slots and interceptions</option>
        </select>
        <select
          aria-label="Sort routes"
          value={sort}
          onChange={(event) => {
            setSort(event.target.value);
            setPage(0);
          }}
        >
          <option value="url">URL A–Z</option>
          <option value="reverse">URL Z–A</option>
          <option value="source">Source path</option>
        </select>
        <div
          className="segmented"
          role="group"
          aria-label="Route explorer display"
        >
          <button
            type="button"
            aria-pressed={mode === 'list'}
            onClick={() => setMode('list')}
          >
            List
          </button>
          <button
            type="button"
            aria-pressed={mode === 'tree'}
            onClick={() => setMode('tree')}
          >
            Tree
          </button>
        </div>
      </div>
      <div className="split">
        <section className="panel min-w-0" aria-label="Routes">
          {visible.length === 0 ? (
            <Empty title="No routes match">Check the search and filters.</Empty>
          ) : mode === 'list' ? (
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
            <div className="tree">
              <TreeBranch
                branch={routeDirectories(analysis.project.appDir, visible)}
                {...{ selected, onSelect, onOpen }}
              />
            </div>
          )}
          <Pagination
            count={filtered.length}
            size={80}
            page={currentPage}
            onPage={setPage}
          />
        </section>
        <RouteDetails route={selected} analysis={analysis} onOpen={onOpen} />
      </div>
    </div>
  );
}

export function RouteRow({
  route,
  selected,
  onSelect,
  onOpen,
}: {
  route: Route;
  selected: boolean;
  onSelect: SelectRoute;
  onOpen: OpenSource;
}) {
  return (
    <li className={`route-row ${selected ? 'chosen' : ''}`}>
      <button
        type="button"
        className="route-select"
        aria-pressed={selected}
        onClick={() => onSelect(route)}
      >
        <RouteKind route={route} />
        <code>
          {route.urlPattern ?? route.segments.at(-1) ?? 'Unresolved URL'}
        </code>
      </button>
      <div className="row-meta">
        <SourceLink source={route.source} onOpen={onOpen} />
        {route.methods.map(({ name }) => (
          <span className="method" key={name}>
            {name}
          </span>
        ))}
        {route.layouts.length > 0 && (
          <span>
            {route.layouts.length}{' '}
            {route.layouts.length === 1 ? 'layout' : 'layouts'}
          </span>
        )}
        {route.slots.length > 0 && <span>Slot</span>}
        {route.interception && <span>Interception</span>}
      </div>
    </li>
  );
}

function TreeBranch({
  branch,
  selected,
  onSelect,
  onOpen,
}: {
  branch: ReturnType<typeof routeDirectories>;
  selected?: Route;
  onSelect: SelectRoute;
  onOpen: OpenSource;
}) {
  return (
    <details open>
      <summary>
        <code>{branch.name}</code>
      </summary>
      <div className="tree-children">
        {branch.routes.length > 0 && (
          <ul>
            {branch.routes.map((route) => (
              <RouteRow
                key={route.id}
                route={route}
                selected={selected?.id === route.id}
                onSelect={onSelect}
                onOpen={onOpen}
              />
            ))}
          </ul>
        )}
        {[...branch.children.values()].map((child) => (
          <TreeBranch
            key={child.path}
            branch={child}
            {...{ selected, onSelect, onOpen }}
          />
        ))}
      </div>
    </details>
  );
}
