export type AppDirectory = 'app' | 'src/app';

export interface Project {
  root: string;
  name: string;
  appDir: AppDirectory | null;
}

export interface SourceLocation {
  path: string;
  line: number;
  column: number;
}

export const specialFileKinds = [
  'page',
  'layout',
  'template',
  'loading',
  'error',
  'global-error',
  'not-found',
  'default',
  'route',
] as const;

export type SpecialFileKind = (typeof specialFileKinds)[number];

export interface SpecialFile {
  kind: SpecialFileKind;
  source: SourceLocation;
}

export interface Parameter {
  name: string;
  kind: 'dynamic' | 'catch-all' | 'optional-catch-all';
}

export const httpMethods = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
] as const;

export interface Method {
  name: (typeof httpMethods)[number];
  source: SourceLocation;
}

export interface Observation {
  kind: 'directive' | 'export' | 'segment-config' | 'dynamic-api';
  name: string;
  evidence: string;
  source: SourceLocation;
}

export interface Slot {
  directory: string;
  ownerDirectory: string;
  fallback?: SourceLocation;
}

export interface Route {
  id: string;
  kind: 'page' | 'handler';
  urlPattern: string | null;
  directory: string;
  segments: string[];
  groups: string[];
  slots: string[];
  interception: string | null;
  parameters: Parameter[];
  source: SourceLocation;
  layouts: SourceLocation[];
  specialFiles: SpecialFile[];
  methods: Method[];
  methodAnalysis?: 'complete' | 'partial';
}

export function isPrimaryRoute(
  route: Route,
): route is Route & { urlPattern: string } {
  return (
    route.urlPattern !== null && !route.slots.length && !route.interception
  );
}

export interface Diagnostic {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  evidence: string;
  source: SourceLocation;
  routeIds?: string[];
}

export interface MetadataField {
  key: string;
  value: string | null;
  source: SourceLocation;
}

export interface Analysis {
  metadata: MetadataField[];
  project: { name: string; appDir: AppDirectory };
  routes: Route[];
  files: SpecialFile[];
  diagnostics: Diagnostic[];
  observations: Observation[];
  slots: Slot[];
}
