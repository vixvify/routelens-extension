# RouteLens implementation progress

RouteLens inspects local Next.js App Router projects from the VS Code desktop extension. The core uses the file system and TypeScript syntax trees. The extension owns workspace integration and passes a typed snapshot to the webview.

| Milestone                 | Status   | Acceptance                                                                                                                                    |
| ------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Foundation             | Verified | Workspace installs, lints, type-checks and builds. Development Host opens one inspector tab and reuses it.                                    |
| 2. Routing core           | Verified | Discover projects across workspace roots. Resolve standard routes and report filesystem layout and special-file relationships using fixtures. |
| 3. API analysis           | Verified | Extract explicit HTTP method exports with locations. Exercise supported exports and uncertain cases.                                          |
| 4. VS Code integration    | Verified | Open one inspector from the Command Palette, select a project, browse and navigate routes, and refresh after saved file changes.              |
| 5. Dashboard              | Verified | Show real snapshots in five views. Verify search, details, source navigation, graph interactions and themed states.                           |
| 6. Diagnostics and export | Verified | Publish actionable diagnostics, show configurable CodeLens and export a relative-path JSON report.                                            |
| 7. Release preparation    | Verified | Run validation and a Development Host smoke test, build and install a VSIX, document coverage and configure CI.                               |

## Design decisions

- Bundle the extension and webview independently. Keep analysis and protocol types free of VS Code and React.
- Use relative paths in analysis snapshots and exports. Resolve navigation against the active snapshot in the extension.
- Discover and analyze read-only. Never execute configuration or route source. Skip symlinks and operate within trusted local workspaces.
- Cache unchanged source observations. Debounce filesystem events and discard superseded analysis.
- Represent layout ancestry as filesystem structure. Identify advanced branches whose runtime behavior requires more context.

## Current checkpoint

All seven milestones are verified locally. `pnpm check` passed 21 tests plus formatting, lint, type checks and builds. The Development Host smoke test verified tab reuse, source navigation, file watching, Problems and configurable CodeLens. Export Route Report wrote and verified a schema v1 JSON report through the save dialog.

Built and installed the VSIX in an isolated VS Code profile. Checked multi-root project selection and the revised API Inspector in the Light Modern theme. Four methods for one endpoint appeared in separate rows, and the POST source link opened at line 6. Earlier visual checks covered the graph, search and source links in the dark theme and method legibility in High Contrast Light. The package includes the repository's Apache-2.0 license and NOTICE.

A local scan of 500 synthetic routes took about 1.34 s cold and 0.72 s on repeat. The production dependency audit found no known vulnerabilities at the high threshold. The GitHub Actions workflow is configured for Linux and Windows and publishes the Linux build as a workflow artifact.

Named slots are structural. Interception targets, runtime rendering modes, cross-module export resolution, and Middleware or Proxy inspection remain deferred. See `routing-support.md` for analysis boundaries.

## Route navigation and Page Inspector

- Verified shared URL matching for static precedence, dynamic parameters, catch-alls and tied primary matches. File lookup uses the selected route snapshot's structural relationships.
- Verified navigation indexing with fixtures for router aliases, `replace`, redirects, templates, source locations, saved edits and excluded project roots. The Development Host smoke test checked command registration and rejection of stale link requests.
- Verified Page Inspector filtering and opened the page-only tab from an installed VSIX in an isolated VS Code profile. `pnpm check` passed 28 tests plus formatting, lint, type checks and builds. The VSIX was built and installed locally.

## Inline references and route tracing

- Overview now traces a concrete URL and expands layouts into their descendant pages. The inspector uses cyan, mint and orange accents in its dark theme.
- Find links includes browser navigation, requests, forms and unsaved edits to existing project files. Unverified path literals, branches and templates are possible matches. Arbitrary runtime destinations and cross-module evaluation remain unsupported.
- `pnpm check` passed 30 tests plus formatting, lint, type checks and builds. Tested the bundled UI with local fixture data at 390, 760 and 1120 px. In an isolated VS Code Development Host, the Pages view listed nine references to the dynamic user route. Filtering for Replace and opening the first hit selected `components/navigation.tsx` at line 22, column 45. The native picker also opened the expected about link. Built the local VSIX.

## Page and API inspection

- Core tests verify local imports, shared and client module paths, request methods, reachable pages and selected metadata declarations. The analysis is static. Raw metadata stays out of exported reports.
- The extension accepts route IDs against the selected snapshot for on-demand inspections. The local 0.1.1 VSIX is verified. No publication or release was made.
- Fixed TypeScript import substitutions, alias fallback and Axios client resolution. Consumers now shows requests without a traced page and keeps the current section when switching methods on one endpoint. Custom wrappers and computed base URLs remain unresolved. See [routing support](routing-support.md) for limits.
- `pnpm check` passed 40 tests, formatting, linting, type checks and all builds. `pnpm test:host` verified tab reuse, source navigation, the link picker, file changes, Problems and CodeLens. Browser checks exercised all six views at 390, 760 and 1120 px, including filters, graph selection, method switching and status screens.
- Installed 0.1.1 in isolated VS Code profiles with local fixtures. Confirmed one imported fetch and one independent Axios GET, then a single PATCH that opened the requested source location. Also exercised component and client graphs, layout and page metadata, inline references, URL and file lookup, refresh, schema v1 export, multi-root project switching, diagnostics and Activity Bar navigation. High contrast was checked for Consumers and Diagnostics. These checks use sample code and do not validate runtime traffic in arbitrary applications.
