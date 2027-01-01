import type { ComponentInspection } from '../inspection/components.js';
import type { RouteLink } from '../navigation/link-index.js';
import type { Analysis, AppDirectory, SourceLocation } from './model.js';

export interface ProjectChoice {
  id: string;
  name: string;
  location: string;
  appDir: AppDirectory | null;
}

interface StateBase {
  projects: ProjectChoice[];
  selectedProjectId: string | null;
}

export type InspectorState = StateBase &
  (
    | { status: 'loading' | 'select-project' }
    | { status: 'unsupported'; message: string }
    | { status: 'error'; message: string }
    | { status: 'ready'; snapshot: number; analysis: Analysis }
  );

export interface LinkResult {
  type: 'routeLinks';
  routeId: string;
  snapshot: number;
  links: RouteLink[] | null;
}

export type HostMessage =
  | LinkResult
  | {
      type: 'components';
      routeId: string;
      snapshot: number;
      result: ComponentInspection | null;
    }
  | {
      type: 'initialAnalysis' | 'analysisUpdated';
      state: InspectorState;
      routeId: string | null;
    }
  | {
      type: 'analysisError';
      state: StateBase & { status: 'error'; message: string };
    }
  | { type: 'routeSelected'; routeId: string };

export type ClientMessage =
  | { type: 'ready' | 'refresh' }
  | { type: 'selectProject'; projectId: string }
  | {
      type: 'selectRoute' | 'findRouteLinks' | 'inspectComponents';
      routeId: string;
      snapshot: number;
    }
  | { type: 'openSource'; source: SourceLocation; snapshot: number };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function identifier(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 8192;
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function parseClientMessage(value: unknown): ClientMessage | null {
  if (!record(value)) return null;
  switch (value.type) {
    case 'ready':
    case 'refresh':
      return { type: value.type };
    case 'selectProject':
      return identifier(value.projectId)
        ? { type: value.type, projectId: value.projectId }
        : null;
    case 'selectRoute':
    case 'findRouteLinks':
    case 'inspectComponents':
      return identifier(value.routeId) && positiveInteger(value.snapshot)
        ? { type: value.type, routeId: value.routeId, snapshot: value.snapshot }
        : null;
    case 'openSource': {
      const { source, snapshot } = value;
      if (!positiveInteger(snapshot) || !record(source)) return null;
      const { path, line, column } = source;
      return identifier(path) &&
        positiveInteger(line) &&
        positiveInteger(column)
        ? { type: value.type, source: { path, line, column }, snapshot }
        : null;
    }
    default:
      return null;
  }
}
