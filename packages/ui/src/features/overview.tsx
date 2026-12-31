import { Icon, Pattern } from '../components/visuals';
import { useMemo, useState } from 'react';
import { RouteMatcher, urlPath } from '@routelens/core/match-url';
import { isPrimaryRoute } from '@routelens/core/model';
import type { Analysis, Route, SourceLocation } from '@routelens/core/model';
import { FilePath, SourceLink, RouteKind } from '../components/shared';
import type { OpenSource, SelectRoute } from '../components/shared';

function examplePath(routes: Route[]) {
  const primary = routes.filter(isPrimaryRoute);
  const pattern = (
    primary.find((r) => r.parameters.length && r.kind === 'page') ?? primary[0]
  )?.urlPattern;
  return pattern?.replace(/\[\[?[^\]]+\]\]?/gu, '42') ?? '';
}

function LayoutImpact({
  routes,
  source,
  total,
  onSelect,
  onOpen,
}: {
  routes: Route[];
  source: SourceLocation;
  total: number;
  onSelect: SelectRoute;
  onOpen: OpenSource;
}) {
  const [expanded, setExpanded] = useState(false);
  const [limit, setLimit] = useState(12);
  return (
    <details onToggle={(e) => setExpanded(e.currentTarget.open)}>
      <summary>
        <code>
          <FilePath path={source.path} />
        </code>
        <span>
          {routes.length} {routes.length === 1 ? 'page' : 'pages'}
        </span>
        <span className="impact-meter">
          <i
            style={{ width: `${(100 * routes.length) / Math.max(total, 1)}%` }}
          />
        </span>
      </summary>
      {expanded && (
        <div className="impact-body">
          <SourceLink source={source} onOpen={onOpen}>
            Open layout ↗
          </SourceLink>
          {routes.slice(0, limit).map((route) => (
            <button key={route.id} onClick={() => onSelect(route)}>
              <code>{route.urlPattern ?? route.directory}</code>
              {route.slots.length > 0 && ' · Slot'} →
            </button>
          ))}
          {limit < routes.length && (
            <button
              className="text-button"
              onClick={() => setLimit(limit + 30)}
            >
              Show more
            </button>
          )}
        </div>
      )}
    </details>
  );
}

export function Overview({
  analysis,
  onOpen,
  onSelect,
  onDiagnostics,
}: {
  analysis: Analysis;
  onSelect: SelectRoute;
  onOpen: OpenSource;
  onDiagnostics: () => void;
}) {
  const { routes, files, diagnostics } = analysis;
  const [input, setInput] = useState<string>();
  const sample = useMemo(() => examplePath(routes), [routes]);
  const lookup = useMemo(() => new RouteMatcher(routes), [routes]);
  const path = urlPath(input ?? sample);
  const results = path ? lookup.match(path) : [];
  const pages = routes.filter((r) => r.kind === 'page').length;
  const known = routes.filter((r) => r.urlPattern !== null);
  const dynamic = known.filter((r) => r.parameters.length).length;
  const layouts = useMemo(() => {
    const map = new Map<string, { source: SourceLocation; routes: Route[] }>();
    for (const file of files)
      if (file.kind === 'layout')
        map.set(file.source.path, { source: file.source, routes: [] });
    for (const route of routes)
      for (const layout of route.layouts)
        map.get(layout.path)?.routes.push(route);
    return [...map.values()].sort(
      (a, b) =>
        b.routes.length - a.routes.length ||
        a.source.path.localeCompare(b.source.path),
    );
  }, [routes, files]);
  return (
    <div className="overview">
      <div className="overview-tools">
        <section className="trace">
          <h2>
            <Icon name="routes" size={24} />
            Trace URL
          </h2>
          <div className="trace-field">
            <Icon name="search" size={18} />
            <input
              type="search"
              aria-label="Trace URL"
              placeholder="Paste a URL or path"
              spellCheck={false}
              value={input ?? sample}
              onChange={(e) => setInput(e.target.value)}
              onFocus={(e) => e.target.select()}
            />
          </div>
          <div className="trace-hint">
            {input === undefined && sample
              ? 'Example from your routes'
              : 'Matches App Router paths before rewrites'}
          </div>
          <div aria-live="polite">
            {results.map(({ route, parameters }) => (
              <article key={route.id}>
                <div className="trace-match">
                  <RouteKind route={route} />
                  <Pattern path={route.urlPattern ?? route.directory} />
                  <button
                    className="text-button"
                    onClick={() => onSelect(route)}
                  >
                    Inspect →
                  </button>
                </div>
                {parameters.map((p) => (
                  <div className="binding" key={p.name}>
                    <code>{p.name}</code> ={' '}
                    <code>
                      {Array.isArray(p.value)
                        ? p.value.join('/') || '(empty)'
                        : p.value}
                    </code>
                  </div>
                ))}
                <ol className="trace-chain">
                  {[...route.layouts, route.source].map((source, i) => (
                    <li key={source.path}>
                      <div className="trace-node">
                        <Icon
                          name={
                            i === route.layouts.length
                              ? route.kind === 'page'
                                ? 'pages'
                                : 'api'
                              : 'layers'
                          }
                          size={18}
                        />
                      </div>
                      <span>
                        {i === route.layouts.length
                          ? route.kind === 'page'
                            ? 'Page'
                            : 'Handler'
                          : i === 0
                            ? 'Root layout'
                            : 'Layout'}
                      </span>
                      <SourceLink source={source} onOpen={onOpen} />
                    </li>
                  ))}
                </ol>
              </article>
            ))}
            {!results.length && (
              <p className="muted">
                {!routes.length
                  ? 'No pages or handlers found.'
                  : !path
                    ? 'Enter a path starting with / or a full HTTP(S) URL.'
                    : 'No primary route matches this path.'}
              </p>
            )}
          </div>
        </section>
        <section className="impact">
          <h2>
            <Icon name="layers" size={22} />
            Layout impact
          </h2>
          <p className="muted">Expand a layout to see the pages under it.</p>
          <div className="impact-list">
            {layouts.map((item) => (
              <LayoutImpact
                key={item.source.path}
                {...item}
                total={pages}
                onSelect={onSelect}
                onOpen={onOpen}
              />
            ))}
            {!layouts.length && <p>No layouts found.</p>}
          </div>
        </section>
      </div>
      <footer className="summary-strip">
        <code>
          <Icon name="folder" />
          {analysis.project.appDir}/
        </code>
        <span>
          <Icon name="pages" />
          <b>{pages}</b> {pages === 1 ? 'page' : 'pages'}
        </span>
        <span>
          <Icon name="api" />
          <b>{routes.length - pages}</b> API{' '}
          {routes.length - pages === 1 ? 'endpoint' : 'endpoints'}
        </span>
        <span>
          <Icon name="static" />
          <b>{known.length - dynamic}</b> static
        </span>
        <span>
          <Icon name="dynamic" />
          <b>{dynamic}</b> dynamic
        </span>
        <span>
          <Icon name="layers" />
          <b>{layouts.length}</b> {layouts.length === 1 ? 'layout' : 'layouts'}
        </span>
        <button className="text-button" onClick={onDiagnostics}>
          <Icon name="diagnostics" />
          {diagnostics.length} diagnostics →
        </button>
      </footer>
      {routes.length !== known.length && (
        <p className="muted">
          {routes.length - known.length} unresolved URL patterns
        </p>
      )}
      {routes.some((r) => r.methodAnalysis === 'partial') && (
        <p className="muted">Some HTTP exports are partially resolved.</p>
      )}
      <details className="overview-coverage">
        <summary>Routing coverage</summary>
        <dl className="coverage">
          <div>
            <dt>URL patterns</dt>
            <dd>Static, dynamic, catch-all, and optional catch-all.</dd>
          </div>
          <div>
            <dt>Page structure</dt>
            <dd>
              Route groups, private folders, and filesystem layout ancestry.
            </dd>
          </div>
          <div>
            <dt>Advanced branches</dt>
            <dd>
              Named slots and interception markers are identified. Runtime
              composition and interception targets remain unresolved.
            </dd>
          </div>
        </dl>
      </details>
    </div>
  );
}
