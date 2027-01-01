import { useEffect, useState } from 'react';
import type { ComponentInspection, ComponentUse } from '@routelens/core';
import type { HostMessage } from '@routelens/core/protocol';
import { SourceLink, type OpenSource } from '../../components/shared';
import { Icon } from '../../components/visuals';
import { send } from '../../vscode';

interface BranchProps {
  data: ComponentInspection;
  item: ComponentUse;
  ancestors?: number[];
  onOpen: OpenSource;
}

function Branch({ data, item, ancestors, onOpen }: BranchProps) {
  const [open, setOpen] = useState(false);
  const id = item.definition;
  const definition = id === undefined ? undefined : data.definitions[id];
  const cycle = id !== undefined && ancestors?.includes(id);
  const expandable = ancestors && !cycle && !!definition?.children.length;
  return (
    <li>
      <div className="component-row">
        {expandable ? (
          <button
            type="button"
            aria-label={`${open ? 'Collapse' : 'Expand'} ${item.name}`}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? '▾' : '▸'}
          </button>
        ) : (
          <Icon name="layers" size={15} />
        )}
        <div>
          {definition ? (
            <SourceLink source={definition.source} onOpen={onOpen}>
              {item.name}
            </SourceLink>
          ) : (
            <code>{item.name}</code>
          )}
          {item.count > 1 && <span className="muted"> ×{item.count}</span>}
          {cycle && <span className="muted"> · Recursive</span>}
        </div>
        <SourceLink source={item.source} onOpen={onOpen}>
          Line {item.source.line}
        </SourceLink>
      </div>
      {expandable && open && definition && id !== undefined && (
        <ul>
          {definition.children.map((child) => (
            <Branch
              key={child.name}
              item={child}
              ancestors={[...ancestors, id]}
              data={data}
              onOpen={onOpen}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function Components({
  id,
  tree,
  snapshot,
  onOpen,
}: {
  id: string;
  tree: boolean;
  snapshot: number;
  onOpen: OpenSource;
}) {
  const [data, setData] = useState<ComponentInspection | null>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    function receive({ data }: MessageEvent<HostMessage>) {
      if (
        data?.type === 'components' &&
        data.snapshot === snapshot &&
        data.routeId === id
      )
        setData(data.result);
    }
    window.addEventListener('message', receive);
    send({ type: 'inspectComponents', routeId: id, snapshot });
    return () => window.removeEventListener('message', receive);
  }, [id, snapshot, revision]);
  if (data === undefined)
    return <section role="status">Reading page JSX…</section>;
  return (
    <section>
      <div className="reference-bar">
        <strong>
          {tree ? 'Component Tree' : 'Direct components'}
          {data && ` · ${data.roots.length}`}
        </strong>
        <button
          className="text-button"
          onClick={() => {
            setData(undefined);
            setRevision(revision + 1);
          }}
        >
          Rescan
        </button>
      </div>
      {!data ? (
        <p role="alert">Unable to inspect this page.</p>
      ) : !data.roots.length ? (
        <p className="muted">
          {data.partial
            ? 'Could not resolve the page component.'
            : 'No component tags in this page’s JSX.'}
        </p>
      ) : (
        <>
          <p className="muted">
            {tree
              ? 'Expand a component to see the JSX it uses.'
              : 'Names open definitions. Line numbers open the first use.'}
          </p>
          <ul className="component-list">
            {data.roots.map((item) => (
              <Branch
                key={item.name}
                data={data}
                item={item}
                ancestors={tree ? [] : undefined}
                onOpen={onOpen}
              />
            ))}
          </ul>
          {data.partial && (
            <p className="muted">
              Partial tree. Some definitions are external, unresolved or beyond
              inspection limits.
            </p>
          )}
        </>
      )}
    </section>
  );
}
