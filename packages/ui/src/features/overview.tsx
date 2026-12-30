import type { Analysis } from '@routelens/core/model';

export function Overview({
  analysis,
  onDiagnostics,
}: {
  analysis: Analysis;
  onDiagnostics: () => void;
}) {
  const { routes, files, diagnostics } = analysis;
  const errors = diagnostics.filter(
    ({ severity }) => severity === 'error',
  ).length;
  const warnings = diagnostics.filter(
    ({ severity }) => severity === 'warning',
  ).length;
  const known = routes.filter(({ urlPattern }) => urlPattern !== null);
  const counts = [
    {
      label: 'Pages',
      count: routes.filter(({ kind }) => kind === 'page').length,
    },
    {
      label: 'API handlers',
      count: routes.filter(({ kind }) => kind === 'handler').length,
    },
    {
      label: 'Static patterns',
      count: known.filter(({ parameters }) => !parameters.length).length,
    },
    {
      label: 'Dynamic patterns',
      count: known.filter(({ parameters }) => parameters.length).length,
    },
    {
      label: 'Layouts',
      count: files.filter(({ kind }) => kind === 'layout').length,
    },
    { label: 'Diagnostics', count: diagnostics.length },
  ];
  return (
    <div className="overview">
      <header className="project-heading">
        <code className="app-path">{analysis.project.appDir}/</code>
        <h2>{analysis.project.name}</h2>
      </header>
      <dl className="stats" aria-label="Project statistics">
        {counts.map(({ label, count }) => (
          <div className="stat" key={label}>
            <dt>{label}</dt>
            <dd>{count}</dd>
          </div>
        ))}
      </dl>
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
        <section className="overview-section">
          <h3>Analysis status</h3>
          <p>
            {diagnostics.length
              ? `${errors} errors, ${warnings} warnings, ${diagnostics.length - errors - warnings} informational`
              : 'No routing diagnostics.'}
          </p>
          {routes.length !== known.length && (
            <p className="muted">
              {routes.length - known.length}{' '}
              {routes.length - known.length === 1
                ? 'entry has'
                : 'entries have'}{' '}
              an unresolved URL.
            </p>
          )}
          {routes.some(
            ({ methodAnalysis }) => methodAnalysis === 'partial',
          ) && (
            <p className="muted">
              Some HTTP exports could only be inspected partially.
            </p>
          )}
          {!routes.length && (
            <p className="muted">
              No routable page or handler files were discovered.
            </p>
          )}
          {diagnostics.length > 0 && (
            <button
              className="quiet-button"
              type="button"
              onClick={onDiagnostics}
            >
              View diagnostics
            </button>
          )}
        </section>
    </div>
  );
}
