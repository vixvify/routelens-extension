import type { Route, SourceLocation } from '@routelens/core/model';

export interface GraphEntry {
  id: string;
  label: string;
  detail: string;
  kind: 'app' | 'group' | 'slot' | 'layout' | 'page' | 'handler';
  route?: Route;
  source?: SourceLocation;
}

interface Branch extends GraphEntry {
  children: Branch[];
}

export function graphStructure(appDir: string, routes: Route[]) {
  const root: Branch = {
    id: 'app',
    label: appDir,
    detail: 'App Router',
    kind: 'app',
    children: [],
  };
  const entries = new Map<string, Branch>([[root.id, root]]);
  for (const route of routes) {
    const branchContexts = [
      ...route.groups.map((path) => ({
        directory: `${appDir}/${path}`,
        kind: 'group' as const,
      })),
      ...route.slots.map((path) => ({
        directory: `${appDir}/${path}`,
        kind: 'slot' as const,
      })),
      ...route.layouts.map((source) => ({
        directory: source.path.slice(0, source.path.lastIndexOf('/')),
        source,
        kind: 'layout' as const,
      })),
    ].sort((a, b) => a.directory.length - b.directory.length);
    let parent = root;
    for (const context of branchContexts) {
      const id = `${context.kind}:${context.directory}`;
      let branch = entries.get(id);
      if (!branch) {
        const source = 'source' in context ? context.source : undefined;
        branch = {
          id,
          kind: context.kind,
          label: context.directory.split('/').at(-1) ?? appDir,
          detail: source?.path ?? context.directory,
          children: [],
          source,
        };
        entries.set(id, branch);
        parent.children.push(branch);
      }
      parent = branch;
    }
    parent.children.push({
      id: `entry:${route.id}`,
      kind: route.kind,
      label: route.urlPattern ?? route.segments.at(-1) ?? 'Unresolved URL',
      detail: route.source.path,
      children: [],
      route,
      source: route.source,
    });
  }

  const nodes: { entry: GraphEntry; x: number; y: number }[] = [];
  const edges: { id: string; source: string; target: string }[] = [];
  let nextRow = 0;
  const position = (branch: Branch, depth: number): number => {
    const { children, ...entry } = branch;
    const first = nextRow;
    for (const child of children) {
      position(child, depth + 1);
      edges.push({
        id: `${branch.id}>${child.id}`,
        source: branch.id,
        target: child.id,
      });
    }
    const row = children.length ? (first + nextRow - 1) / 2 : nextRow++;
    nodes.push({ entry, x: depth * 252, y: row * 86 });
    return row;
  };
  position(root, 0);
  return { nodes, edges };
}
