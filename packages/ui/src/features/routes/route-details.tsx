import { MetadataInspector } from './metadata';
import { DependencyInspector } from './dependencies';
import { Icon, Pattern } from '../../components/visuals';
import { useMemo, useState } from 'react';
import { isPrimaryRoute } from '@routelens/core/model';
import type { Analysis, Method, Route } from '@routelens/core/model';
import {
  DiagnosticEntry,
  Empty,
  FilePath,
  RouteKind,
  SourceLink,
} from '../../components/shared';
import { IncomingLinks } from './incoming-links';
import type { OpenSource } from '../../components/shared';

type Section =
  | 'Components'
  | 'Metadata'
  | 'Consumers'
  | 'Find links'
  | 'Parameters'
  | 'Layouts'
  | 'Files'
  | 'Slots'
  | 'HTTP exports'
  | 'Rendering'
  | 'Diagnostics';

export function RouteDetails({
  route,
  analysis,
  focusMethod,
  onOpen,
  snapshot,
  emptyTitle,
}: {
  route?: Route;
  analysis: Analysis;
  focusMethod?: Method | null;
  onOpen: OpenSource;
  snapshot: number;
  emptyTitle?: string;
}) {
  const [section, setSection] = useState<Section>();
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

  if (!route || !related)
    return (
      <aside className="details panel">
        <Empty
          title={
            emptyTitle ??
            (focusMethod === undefined
              ? 'Select a route'
              : 'Select a method or endpoint')
          }
        />
      </aside>
    );

  const { files, diagnostics, observations, slots } = related;
  const sections: Section[] = [];
  if (route.parameters.length) sections.push('Parameters');
  if (route.layouts.length) sections.push('Layouts');
  if (files.length) sections.push('Files');
  if (slots.length) sections.push('Slots');
  if (route.kind === 'handler' && focusMethod === undefined)
    sections.push('HTTP exports');
  if (observations.length) sections.push('Rendering');
  if (diagnostics.length) sections.push('Diagnostics');
  const first = sections[0] ?? (route.kind === 'page' ? 'Metadata' : undefined);
  if (route.kind === 'page') sections.unshift('Components', 'Metadata');
  else if (isPrimaryRoute(route)) sections.unshift('Consumers');
  if (isPrimaryRoute(route)) sections.unshift('Find links');
  const current = section && sections.includes(section) ? section : first;

  return (
    <aside className="details panel" aria-label="Route details">
      <header className="detail-heading">
        <div className="detail-title">
          {focusMethod ? (
            <span data-method={focusMethod.name} className="method">
              {focusMethod.name}
            </span>
          ) : (
            <RouteKind route={route} />
          )}
          <h2>
            <Pattern path={route.urlPattern ?? 'Unresolved URL'} />
          </h2>
        </div>
        {focusMethod ? (
          <SourceLink source={focusMethod.source} onOpen={onOpen}>
            <FilePath path={focusMethod.source.path} />:
            {focusMethod.source.line}
          </SourceLink>
        ) : (
          <SourceLink source={route.source} onOpen={onOpen} />
        )}
        {focusMethod === null && (
          <p className="muted">No explicit methods resolved.</p>
        )}
        {route.slots.length > 0 && route.urlPattern && (
          <p className="muted">Named slot URL pattern</p>
        )}
        {route.interception && (
          <p className="muted">
            Interception marker <code>{route.interception}</code>
          </p>
        )}
      </header>
      {(sections.length > 1 || sections[0] === 'Find links') && (
        <div
          className="detail-nav"
          role="group"
          aria-label="Route detail sections"
        >
          {sections.map((name) => (
            <button
              type="button"
              key={name}
              aria-pressed={current === name}
              onClick={() => setSection(name)}
            >
              {name === 'Find links' && <Icon name="links" size={14} />}
              {name}
            </button>
          ))}
        </div>
      )}
      {!current && sections.includes('Consumers') && (
        <section className="muted">
          Choose Consumers to find {focusMethod?.name} requests, or Find links
          to search across methods.
        </section>
      )}
      {current === 'Metadata' && (
        <MetadataInspector
          route={route}
          fields={analysis.metadata}
          onOpen={onOpen}
        />
      )}
      {(current === 'Components' || current === 'Consumers') && (
        <DependencyInspector
          key={snapshot}
          route={route}
          routes={analysis.routes}
          onOpen={onOpen}
          method={focusMethod}
          snapshot={snapshot}
        />
      )}
      {current === 'Find links' && (
        <IncomingLinks
          key={snapshot}
          snapshot={snapshot}
          route={route}
          onOpen={onOpen}
        />
      )}
      {current === 'Parameters' && (
        <section>
          {sections.length === 1 && <h3>Parameters</h3>}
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
      {current === 'Layouts' && (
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
      {current === 'Files' && (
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
      {current === 'Slots' && (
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
      {current === 'HTTP exports' && (
        <section>
          <h3>Explicit HTTP exports</h3>
          {route.methods.length ? (
            <ul className="data-list">
              {route.methods.map(({ name, source }) => (
                <li key={name}>
                  <code className="method">{name}</code>
                  <SourceLink source={source} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No explicit methods resolved.</p>
          )}
          <p className="muted">Next.js may supply methods automatically.</p>
        </section>
      )}
      {current === 'Rendering' && (
        <section>
          <h3>Rendering observations</h3>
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
      {current === 'Diagnostics' && (
        <section>
          {sections.length === 1 && <h3>Diagnostics</h3>}
          <ul className="detail-evidence">
            {diagnostics.map((item, index) => (
              <li key={`${item.source.path}:${item.code}:${index}`}>
                <DiagnosticEntry item={item} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
