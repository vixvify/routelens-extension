# Changelog

## Unreleased

- Find request sites without a page import, follow directly imported Axios instances and keep Consumers open when switching methods on an endpoint.
- Resolve local baseUrl imports, path aliases with fallback targets and JavaScript specifiers backed by TypeScript files.

- Explore page imports and client boundaries in a filterable graph. Trace API method consumers back to pages and layouts.
- Inspect static metadata and generator locations with navigation to the source.

- Trace URLs and explore layout impact in Overview. Browse inline references, filter by source or call, and rescan unsaved edits to existing files.
- Detect more link targets including browser navigation, form actions, request calls, concatenated paths and possible pathname literals.

- Add Page Inspector with page-only search, pattern filters, and route details.
- Find associated routes from the current file or resolve an entered URL to its App Router source.
- Find local links, router calls, prefetches, and redirects to a route, with possible template matches labeled separately.

## 0.1.0

- Discover Next.js App Router projects and inspect route patterns, layout chains, special files, and explicit HTTP method exports.
- Browse real routes in five inspector views, including an interactive structural graph.
- Inspect HTTP exports one method at a time and open individual sections of Route Details.
- Navigate to source from the inspector, Activity Bar tree, quick pick, or CodeLens.
- Refresh after saved file changes, review Problems diagnostics, and export a schema v1 JSON report.
- Identify named slots and intercepting branches, and show basic rendering observations with source locations.
