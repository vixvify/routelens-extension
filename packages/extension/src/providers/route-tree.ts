import * as vscode from 'vscode';
import type { SourceLocation } from '@routelens/core/model';
import type { InspectorState } from '@routelens/core/protocol';

interface Item {
  id: string;
  label: string;
  icon: string;
  children: Item[];
  description?: string;
  source?: SourceLocation;
  routeId?: string;
  snapshot?: number;
}

export class RouteTree
  implements vscode.TreeDataProvider<Item>, vscode.Disposable
{
  private readonly emitter = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.emitter.event;
  private roots: Item[] = [];

  update(state: InspectorState): void {
    this.roots = [];
    if (state.status === 'ready') {
      const { analysis, snapshot } = state;
      const directories = new Map<string, Item[]>();
      directories.set(analysis.project.appDir, this.roots);
      const childrenOf = (directory: string): Item[] => {
        const known = directories.get(directory);
        if (known) return known;
        const split = directory.lastIndexOf('/');
        const parent = childrenOf(directory.slice(0, split));
        const label = directory.slice(split + 1);
        const children: Item[] = [];
        const icon =
          label.startsWith('@') || label.startsWith('(')
            ? 'symbol-namespace'
            : label.startsWith('[')
              ? 'symbol-parameter'
              : 'folder';
        parent.push({ id: directory, label, icon, children });
        directories.set(directory, children);
        return children;
      };
      for (const route of analysis.routes) {
        childrenOf(route.directory).push({
          id: route.id,
          label: route.kind === 'handler' ? 'Route handler' : 'Page',
          description: [
            route.urlPattern ?? 'Unresolved URL',
            ...route.methods.map(({ name }) => name),
          ].join(' · '),
          icon: route.kind === 'handler' ? 'symbol-method' : 'file-code',
          children: [],
          source: route.source,
          routeId: route.id,
          snapshot,
        });
      }
      for (const { kind, source } of analysis.files) {
        if (kind === 'page' || kind === 'route') continue;
        childrenOf(source.path.slice(0, source.path.lastIndexOf('/'))).push({
          id: source.path,
          label: source.path.split('/').at(-1) ?? kind,
          icon: kind === 'layout' ? 'layout' : 'file',
          children: [],
          source,
          snapshot,
        });
      }
    }
    this.emitter.fire();
  }

  getChildren(item?: Item): Item[] {
    return item?.children ?? this.roots;
  }

  getTreeItem(item: Item): vscode.TreeItem {
    const treeItem = new vscode.TreeItem(
      item.label,
      item.children.length
        ? vscode.TreeItemCollapsibleState.Collapsed
        : vscode.TreeItemCollapsibleState.None,
    );
    treeItem.id = item.id;
    treeItem.description = item.description;
    treeItem.tooltip = item.source?.path ?? item.id;
    treeItem.iconPath = new vscode.ThemeIcon(item.icon);
    treeItem.contextValue = item.routeId ? 'routelens.route' : undefined;
    if (item.source)
      treeItem.command = {
        command: 'routelens.openSource',
        title: 'Open Source',
        arguments: [item.source, item.snapshot],
      };
    return treeItem;
  }

  dispose(): void {
    this.emitter.dispose();
  }
}
