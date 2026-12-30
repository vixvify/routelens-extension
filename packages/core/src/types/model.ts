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
}

export interface Diagnostic {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  evidence: string;
  source: SourceLocation;
  routeIds?: string[];
}

export interface Analysis {
  project: { name: string; appDir: AppDirectory };
  routes: Route[];
  files: SpecialFile[];
  diagnostics: Diagnostic[];
}
