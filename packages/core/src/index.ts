export * from './types/model.js';
export { discoverProjects, nextConfigNames } from './discovery/discover.js';
export { scanProject, defaultExtensions } from './scanner/scan.js';
export { ProjectAnalyzer, isAnalysisFile } from './parser/analyze.js';
export { createRouteReport } from './report.js';
export { RouteMatcher, urlPath } from './routing/match-url.js';
export { routesForFile } from './routing/related-routes.js';
export { RouteLinkIndex } from './navigation/link-index.js';
export type { RouteLink } from './navigation/link-index.js';
export {
  isIgnoredDirectory,
  resolveProjectFile,
  isInside,
  relativePath,
} from './filesystem.js';
export { inspectDependencies } from './inspection/dependencies.js';
export type { Dependencies, ModuleNode } from './inspection/dependencies.js';
export { inspectComponents } from './inspection/components.js';
export type {
  ComponentInspection,
  ComponentUse,
} from './inspection/components.js';
