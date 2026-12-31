import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Controls,
  Background,
  Position,
  MarkerType,
} from '@xyflow/react';
import type { ModuleNode } from '@routelens/core';
import { SourceLink } from '../../components/shared';
import type { OpenSource } from '../../components/shared';

export const labels = {
  client: 'Client entry',
  server: 'Server directive',
  inherited: 'Client import',
  shared: 'Shared',
  plain: 'Module',
};

function graphFor(modules: ModuleNode[], roots: string[]) {
  const files = new Map(modules.slice(0, 100).map((m) => [m.source.path, m]));
  const depths = new Map<string, number>();
  const edges = [];
  const nodes = [];
  const rows = new Map<number, number>();
  for (const root of roots) if (files.has(root)) depths.set(root, 0);
  // An iterative breadth-first walk keeps cycles and shared descendants finite.
  const visited = new Set<string>();
  for (const start of [...roots, ...files.keys()]) {
    if (!files.has(start)) continue;
    if (!depths.has(start)) depths.set(start, 0);
    if (visited.has(start)) continue;
    const queue = new Set([start]);
    for (const path of queue) {
      visited.add(path);
      const depth = depths.get(path)!;
      for (const edge of files.get(path)?.imports ?? []) {
        if (!files.has(edge.path) || depths.has(edge.path)) continue;
        depths.set(edge.path, depth + 1);
        queue.add(edge.path);
      }
    }
  }
  for (const [path, file] of files) {
    const depth = depths.get(path) ?? 0;
    const row = rows.get(depth) ?? 0;
    rows.set(depth, row + 1);
    nodes.push({
      id: path,
      position: { x: depth * 252, y: row * 102 },
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      className: 'dependency-node ' + file.boundary,
      ariaLabel: path,
      data: {
        file,
        label: (
          <div title={path}>
            <span>{labels[file.boundary]}</span>
            <code>{path.split('/').slice(-2).join('/')}</code>
          </div>
        ),
      },
    });
    for (const [index, edge] of file.imports.entries()) {
      if (files.has(edge.path))
        edges.push({
          id: path + ':' + index,
          source: path,
          target: edge.path,
          markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--cyan)' },
        });
    }
  }
  return { nodes, edges };
}

export function DependencyGraph({
  modules,
  roots,
  onOpen,
  onClose,
}: {
  modules: ModuleNode[];
  roots: string[];
  onOpen: OpenSource;
  onClose: () => void;
}) {
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const [active, setActive] = useState(modules[0]);
  const graph = useMemo(() => graphFor(modules, roots), [modules, roots]);
  useEffect(() => {
    ref.current?.showModal();
    setVisible(true);
  }, []);
  return (
    <dialog
      ref={ref}
      className="dependency-dialog"
      aria-label="Component dependency graph"
      onClose={onClose}
    >
      <header>
        <strong>Component dependencies</strong>
        <button className="quiet-button" onClick={() => ref.current?.close()}>
          Close
        </button>
      </header>
      <p className="muted">
        Arrows follow local imports. Select a module to open its source.
        {modules.length > 100 && ' Showing the first 100 matching modules.'}
      </p>
      <div className="graph-canvas">
        {visible && (
          <ReactFlow
            {...graph}
            fitView
            fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
            minZoom={0.08}
            maxZoom={2}
            nodesDraggable={false}
            nodesConnectable={false}
            deleteKeyCode={null}
            onNodeClick={(_, node) => setActive(node.data.file)}
            onNodeDoubleClick={(_, node) => onOpen(node.data.file.source)}
          >
            <Background />
            <Controls showInteractive={false} />
          </ReactFlow>
        )}
      </div>
      {active && (
        <div className="graph-selection">
          <strong>{labels[active.boundary]}</strong>
          <SourceLink source={active.source} onOpen={onOpen} />
        </div>
      )}
    </dialog>
  );
}
