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

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  layoutLink?: true;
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
  const layoutLinks = new Map<string, GraphEdge>();
  const linkLayout = (source: Branch, target: Branch) => {
    const id = `layout:${source.id}>${target.id}`;
    layoutLinks.set(id, {
      id,
      source: source.id,
      target: target.id,
      layoutLink: true,
    });
  };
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
    ].sort((a, b) => a.directory.length - b.directory.length);
    let routeBranch = root;
    const groups: { directory: string; node: Branch }[] = [];
    for (const context of branchContexts) {
      const id = `${context.kind}:${context.directory}`;
      let branch = entries.get(id);
      if (!branch) {
        branch = {
          id,
          kind: context.kind,
          label: context.directory.split('/').at(-1) ?? appDir,
          detail: context.directory,
          children: [],
        };
        entries.set(id, branch);
        routeBranch.children.push(branch);
      }
      groups.unshift({ directory: context.directory, node: branch });
      routeBranch = branch;
    }
    let previousLayout: Branch | undefined;
    let previousGroup: Branch | undefined;
    for (const source of route.layouts) {
      const directory = source.path.slice(0, source.path.lastIndexOf('/'));
      const group =
        groups.find(
          (item) =>
            directory === item.directory ||
            directory.startsWith(`${item.directory}/`),
        )?.node ?? root;
      const id = `layout:${directory}`;
      let layout = entries.get(id);
      if (!layout) {
        layout = {
          id,
          kind: 'layout',
          label: directory.split('/').at(-1) ?? appDir,
          detail: source.path,
          source,
          children: [],
        };
        entries.set(id, layout);
        (previousLayout && previousGroup === group
          ? previousLayout
          : group
        ).children.push(layout);
      }
      if (previousLayout && previousGroup !== group)
        linkLayout(previousLayout, layout);
      previousLayout = layout;
      previousGroup = group;
    }
    const entry: Branch = {
      id: `entry:${route.id}`,
      kind: route.kind,
      label: route.urlPattern ?? route.segments.at(-1) ?? 'Unresolved URL',
      detail: route.source.path,
      children: [],
      route,
      source: route.source,
    };
    const parent =
      previousLayout && previousGroup === routeBranch
        ? previousLayout
        : routeBranch;
    parent.children.push(entry);
    if (previousLayout && parent !== previousLayout)
      linkLayout(previousLayout, entry);
  }

  const nodes: { entry: GraphEntry; x: number; y: number }[] = [];
  const edges: GraphEdge[] = [];
  let nextRow = 0;
  const position = (branch: Branch, depth: number): void => {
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
  };
  position(root, 0);
  return { nodes, edges: [...edges, ...layoutLinks.values()] };
}
