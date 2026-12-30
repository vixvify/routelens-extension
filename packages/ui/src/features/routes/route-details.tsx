import { useMemo } from 'react';
import type { Analysis, Route } from '@routelens/core/model';
import {
  Empty,
  RouteKind,
  Severity,
  SourceLink,
} from '../../components/shared';
import type { OpenSource } from '../../components/shared';

export function RouteDetails({
  route,
  analysis,
  onOpen,
}: {
  route: Route | undefined;
  analysis: Analysis;
  onOpen: OpenSource;
}) {
  const related = useMemo(() => {
    if (!route) return null;
    const paths = new Set([
      route.source.path,
      ...route.specialFiles.map(({ source }) => source.path),
    ]);
    return {
      files: route.specialFiles.filter(({ kind }) => kind !== 'layout'),
      diagnostics: analysis.diagnostics.filter(
        (item) =>
          item.routeIds?.includes(route.id) || paths.has(item.source.path),
      ),
      observations: analysis.observations.filter((item) =>
        paths.has(item.source.path),
      ),
      slots:
        route.kind === 'page'
          ? analysis.slots.filter(
              ({ ownerDirectory }) =>
                ownerDirectory === route.directory ||
                route.directory.startsWith(`${ownerDirectory}/`),
            )
          : [],
    };
  }, [route, analysis]);

  if (!route || !related) {
    return (
      <aside className="details panel">
        <Empty title="Select a route">
          Choose a route to inspect its source and relationships.
        </Empty>
      </aside>
    );
  }
  const { files, diagnostics, observations, slots } = related;
  return (
    <aside className="details panel" aria-label="Route details">
      <header className="detail-heading">
        <RouteKind route={route} />
        <h2>
          <code>{route.urlPattern ?? 'Unresolved URL'}</code>
        </h2>
        {route.slots.length > 0 && route.urlPattern && (
          <p className="muted">Named slot URL pattern</p>
        )}
        <SourceLink source={route.source} onOpen={onOpen} />
      </header>
      {route.parameters.length > 0 && (
        <section>
          <h3>Parameters</h3>
          <ul className="data-list">
            {route.parameters.map(({ name, kind }) => (
              <li key={name}>
                <code>{name}</code>
                <span className="muted">{kind}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {route.layouts.length > 0 && (
        <section>
          <h3>Layout hierarchy</h3>
          <ol className="layout-chain">
            {route.layouts.map((source, index) => (
              <li key={source.path}>
                <span>{index === 0 ? 'Root layout' : 'Nested layout'}</span>
                <SourceLink source={source} onOpen={onOpen} />
              </li>
            ))}
          </ol>
        </section>
      )}
      {files.length > 0 && (
        <section>
          <h3>Special files</h3>
          <ul className="data-list">
            {files.map(({ kind, source }) => (
              <li key={source.path}>
                <span>{kind}</span>
                <SourceLink source={source} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {slots.length > 0 && (
        <section>
          <h3>Named slots</h3>
          <ul className="data-list">
            {slots.map(({ directory, fallback }) => (
              <li key={directory}>
                <code>{directory}</code>
                {fallback && (
                  <SourceLink source={fallback} onOpen={onOpen}>
                    Fallback
                  </SourceLink>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {route.kind === 'handler' && (
        <section>
          <h3>Explicit HTTP exports</h3>
          {route.methods.length === 0 ? (
            <p className="muted">No HTTP exports resolved.</p>
          ) : (
            <ul className="data-list">
              {route.methods.map(({ name, source }) => (
                <li key={name}>
                  <code className="method">{name}</code>
                  <SourceLink source={source} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          )}
          {route.methodAnalysis === 'partial' && (
            <p className="muted">Some exports could not be resolved locally.</p>
          )}
          <p className="muted">Next.js may supply methods automatically.</p>
        </section>
      )}
      {observations.length > 0 && (
        <section>
          <h3>Rendering observations</h3>
          <p className="muted">Static source evidence for this branch.</p>
          <ul className="detail-evidence">
            {observations.map(({ name, evidence, source }) => (
              <li
                key={`${source.path}:${source.line}:${source.column}:${name}`}
              >
                <code>{name}</code>
                <span>{evidence}</span>
                <SourceLink source={source} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {diagnostics.length > 0 && (
        <section>
          <h3>Diagnostics</h3>
          <ul className="detail-evidence">
            {diagnostics.map((item, index) => (
              <li key={`${item.source.path}:${item.code}:${index}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <Severity severity={item.severity} />
                  <span>{item.message}</span>
                </div>
                <p className="muted">{item.evidence}</p>
                {item.code !== 'unreadable-directory' && (
                  <SourceLink source={item.source} onOpen={onOpen} />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
