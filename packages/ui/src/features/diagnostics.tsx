import { useMemo, useState } from 'react';
import type { Analysis, Diagnostic } from '@routelens/core/model';
import { Empty, Pagination, Severity, SourceLink } from '../components/shared';
import type { OpenSource, SelectRoute } from '../components/shared';
import { slicePage } from './routes/route-data';

const severities: Diagnostic['severity'][] = ['error', 'warning', 'info'];

export function Diagnostics({
  analysis,
  onOpen,
  onSelect,
}: {
  analysis: Analysis;
  onOpen: OpenSource;
  onSelect: SelectRoute;
}) {
  const [severity, setSeverity] = useState('');
  const [page, setPage] = useState(0);
  const routes = useMemo(
    () => new Map(analysis.routes.map((route) => [route.id, route])),
    [analysis.routes],
  );
  const filtered = useMemo(
    () =>
      analysis.diagnostics
        .filter((item) => !severity || item.severity === severity)
        .sort(
          (a, b) =>
            severities.indexOf(a.severity) - severities.indexOf(b.severity) ||
            a.source.path.localeCompare(b.source.path),
        ),
    [analysis.diagnostics, severity],
  );
  const { visible, currentPage } = slicePage(filtered, page, 60);
  return (
    <div>
      <header className="section-heading">
        <h2>Diagnostics</h2>
        <p>Routing issues and analysis limits with source evidence.</p>
      </header>
      <div className="toolbar">
        <select
          aria-label="Filter diagnostic severity"
          value={severity}
          onChange={(event) => {
            setSeverity(event.target.value);
            setPage(0);
          }}
        >
          <option value="">All severities</option>
          <option value="error">Errors</option>
          <option value="warning">Warnings</option>
          <option value="info">Information</option>
        </select>
      </div>
      <section className="panel">
        {visible.length ? (
          <ul className="diagnostic-list">
            {visible.map((item, index) => (
              <li key={`${item.source.path}:${item.code}:${index}`}>
                <div className="diagnostic-heading">
                  <Severity severity={item.severity} />
                  <h3>{item.message}</h3>
                </div>
                <p className="muted evidence">{item.evidence}</p>
                <div className="diagnostic-links">
                  {item.code === 'unreadable-directory' ? (
                    <code>{item.source.path}</code>
                  ) : (
                    <SourceLink source={item.source} onOpen={onOpen} />
                  )}
                  {item.routeIds?.map((id) => {
                    const route = routes.get(id);
                    return (
                      route && (
                        <button
                          key={id}
                          className="text-button"
                          type="button"
                          onClick={() => onSelect(route)}
                        >
                          {route.urlPattern ?? route.directory}
                        </button>
                      )
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="No diagnostics">
            {severity
              ? 'No items match this severity.'
              : 'RouteLens found no issues in the supported conventions.'}
          </Empty>
        )}
        <Pagination
          count={filtered.length}
          size={60}
          page={currentPage}
          onPage={setPage}
        />
      </section>
    </div>
  );
}
