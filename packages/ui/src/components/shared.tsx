import type { ReactNode } from 'react';
import type { Diagnostic, Route, SourceLocation } from '@routelens/core/model';

export type OpenSource = (source: SourceLocation) => void;
export type SelectRoute = (route: Route) => void;

export function Empty({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}

export function FilePath({ path }: { path: string }) {
  return (
    <>
      {path.split('/').map((part, index) => (
        <span key={index}>
          {index > 0 && (
            <>
              /<wbr />
            </>
          )}
          {part}
        </span>
      ))}
    </>
  );
}

export function SourceLink({
  source,
  onOpen,
  children,
}: {
  source: SourceLocation;
  onOpen: OpenSource;
  children?: ReactNode;
}) {
  return (
    <button
      className="source-link"
      type="button"
      title={`Open ${source.path} at line ${source.line}`}
      onClick={() => onOpen(source)}
    >
      <code>
        {children ?? (
          <>
            <FilePath path={source.path} />
            {source.line > 1 ? `:${source.line}` : ''}
          </>
        )}
      </code>
    </button>
  );
}

export function Severity({ severity }: { severity: Diagnostic['severity'] }) {
  const titles = { error: 'Error', warning: 'Warning', info: 'Info' };
  return (
    <span className={`severity severity-${severity}`}>{titles[severity]}</span>
  );
}

export function DiagnosticEntry({
  item,
  onOpen,
  children,
}: {
  item: Diagnostic;
  onOpen: OpenSource;
  children?: ReactNode;
}) {
  return (
    <>
      <div className="diagnostic-heading">
        <Severity severity={item.severity} />
        <p>{item.message}</p>
      </div>
      {item.code === 'unreadable-directory' ? (
        <code>{item.source.path}</code>
      ) : (
        <SourceLink source={item.source} onOpen={onOpen} />
      )}
      <details className="evidence-disclosure">
        <summary>Evidence</summary>
        <p className="muted evidence">{item.evidence}</p>
        {children && <div className="diagnostic-links">{children}</div>}
      </details>
    </>
  );
}

export function RouteKind({ route }: { route: Route }) {
  return (
    <span className={`route-kind ${route.kind}`}>
      {route.kind === 'handler' ? 'API' : 'Page'}
    </span>
  );
}

export function Pagination({
  count,
  size,
  page,
  onPage,
}: {
  count: number;
  size: number;
  page: number;
  onPage: (page: number) => void;
}) {
  if (count <= size) return null;
  return (
    <div className="pagination">
      <p>
        {page * size + 1}–{Math.min(count, (page + 1) * size)} of {count}
      </p>
      <div className="flex gap-2">
        <button type="button" disabled={!page} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <button
          type="button"
          disabled={(page + 1) * size >= count}
          onClick={() => onPage(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
