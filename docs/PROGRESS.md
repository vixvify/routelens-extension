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

## Page component inspection

- Replaced the file import graph with direct page JSX and expandable component definitions. Removed API Consumers. Metadata, route graph and Find links remain separate.
- Component navigation accepts only positions returned for the current snapshot. Resolver limits and unsupported JSX patterns are documented in [routing support](routing-support.md).
- Local 0.1.2 verification passed. `pnpm check` ran 37 tests plus formatting, lint, type checks and builds. The Development Host smoke test passed. Browser checks covered both component views at 390, 760 and 1120 px, including switching without rescanning, Rescan and navigation to the first use.
- Installed the VSIX in a separate VS Code profile. The demo showed UserActions with ActionButton grouped twice and opened its definition at line 4. Confirmed the API panel no longer offers Consumers. Also checked metadata, inline links, URL and file lookup, refresh and schema v1 export. No publication or release.
