import { useDeferredValue, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
} from '@xyflow/react';
import type { Node, NodeProps, NodeTypes } from '@xyflow/react';
import type { Analysis, Route } from '@routelens/core/model';
import { Empty, Pagination, SourceLink } from '../../components/shared';
import type { OpenSource, SelectRoute } from '../../components/shared';
import { byUrl, matchesQuery, slicePage } from '../routes/route-data';
import { graphStructure } from './structure';
import type { GraphEntry } from './structure';

type RouteNode = Node<{ entry: GraphEntry }, 'routeStructure'>;
const labels: Record<GraphEntry['kind'], string> = {
  app: 'App Router',
  group: 'Route group',
  slot: 'Named slot',
  layout: 'Layout',
  page: 'Page',
  handler: 'Route handler',
};

function GraphNode({ data: { entry }, selected }: NodeProps<RouteNode>) {
  return (
    <div
      className={`graph-node node-${entry.kind} ${selected ? 'node-selected' : ''}`}
      title={entry.detail}
    >
      {entry.kind !== 'app' && (
        <Handle position={Position.Left} type="target" />
      )}
      <span>{labels[entry.kind]}</span>
      <code>{entry.label}</code>
      {entry.kind !== 'page' && entry.kind !== 'handler' && (
        <Handle position={Position.Right} type="source" />
      )}
    </div>
  );
}

const nodeTypes = { routeStructure: GraphNode } satisfies NodeTypes;

export function RouteGraph({
  analysis,
  selected,
  onSelect,
  onInspect,
  onOpen,
}: {
  analysis: Analysis;
  selected?: Route;
  onSelect: SelectRoute;
  onInspect: SelectRoute;
  onOpen: OpenSource;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [focused, setFocused] = useState<string | null>(null);
  const filter = useDeferredValue(query);
  const routes = useMemo(
    () =>
      analysis.routes
        .filter((route) => matchesQuery(route, filter))
        .sort(byUrl),
    [analysis.routes, filter],
  );
  const { currentPage, visible } = useMemo(
    () => slicePage(routes, page, 90),
    [routes, page],
  );
  const graph = useMemo(
    () => graphStructure(analysis.project.appDir, visible),
    [analysis.project.appDir, visible],
  );
  const selectedId = focused ?? (selected ? `entry:${selected.id}` : null);
  const active = graph.nodes.find(
    ({ entry }) => entry.id === selectedId,
  )?.entry;
  const activeRoute = active?.route;
  const nodes = graph.nodes.map(({ entry, x, y }): RouteNode => ({
    id: entry.id,
    data: { entry },
    position: { x, y },
    type: 'routeStructure',
    selected: entry.id === selectedId,
    ariaLabel: `${labels[entry.kind]} ${entry.label}`,
  }));
  return (
    <div>
      <header className="section-heading">
        <h2>Route Graph</h2>
        <p>Edges show filesystem layout, group, and slot relationships.</p>
        {graph.edges.some((edge) => edge.layoutLink) && (
          <p>
            Dashed edges link a page or layout to its enclosing layout across a
            group or slot.
          </p>
        )}
      </header>
      <div className="toolbar">
        <input
          type="search"
          aria-label="Filter graph routes"
          placeholder="Filter graph by route or source"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
            setFocused(null);
          }}
        />
      </div>
      <div className="panel graph-panel">
        {nodes.length > 1 ? (
          <div className="graph-canvas">
            <ReactFlow
              key={`${filter}:${currentPage}:${analysis.project.appDir}`}
              nodes={nodes}
              edges={graph.edges.map((edge) =>
                edge.layoutLink
                  ? { ...edge, style: { strokeDasharray: '5 4' } }
                  : edge,
              )}
              nodeTypes={nodeTypes}
              nodesDraggable={false}
              nodesConnectable={false}
              edgesFocusable={false}
              deleteKeyCode={null}
              colorMode="system"
              onlyRenderVisibleElements
              minZoom={0.08}
              maxZoom={2.2}
              fitView
              fitViewOptions={{ padding: 0.16, maxZoom: 1.2 }}
              onNodeClick={(_, node) => {
                setFocused(node.id);
                if (node.data.entry.route) onSelect(node.data.entry.route);
              }}
              onNodeDoubleClick={(_, node) => {
                if (node.data.entry.source) onOpen(node.data.entry.source);
              }}
            >
              <Background gap={18} size={1} />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>
        ) : (
          <Empty title="No routes to graph">
            Adjust the filter or open a project with App Router entries.
          </Empty>
        )}
        <Pagination
          count={routes.length}
          size={90}
          page={currentPage}
          onPage={(value) => {
            setPage(value);
            setFocused(null);
          }}
        />
        {active && (
          <div className="graph-selection">
            <strong>
              {labels[active.kind]} <code>{active.label}</code>
            </strong>
            {active.source && (
              <SourceLink source={active.source} onOpen={onOpen} />
            )}
            {activeRoute && (
              <button
                type="button"
                className="quiet-button"
                onClick={() => onInspect(activeRoute)}
              >
                Inspect route
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
