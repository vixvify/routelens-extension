# RouteLens implementation progress

RouteLens inspects local Next.js App Router projects from the VS Code desktop extension. The core uses the file system and TypeScript syntax trees. The extension owns workspace integration and passes a typed snapshot to the webview.

| Milestone                 | Status      | Acceptance                                                                                                                                    |
| ------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Foundation             | Verified    | Workspace installs, lints, type-checks and builds. Development Host opens one inspector tab and reuses it.                                    |
| 2. Routing core           | Verified    | Discover projects across workspace roots. Resolve standard routes and report filesystem layout and special-file relationships using fixtures. |
| 3. API analysis           | Verified    | Extract explicit HTTP method exports with locations. Exercise supported exports and uncertain cases.                                          |
| 4. VS Code integration    | Verified    | Open one inspector from the Command Palette, select a project, browse and navigate routes, and refresh after saved file changes.              |
| 5. Dashboard              | Verified    | Show real snapshots in five views. Verify search, details, source navigation, graph interactions and themed states.                           |
| 6. Diagnostics and export | Verified    | Publish actionable diagnostics, show configurable CodeLens and export a relative-path JSON report.                                            |
| 7. Release preparation    | In progress | Run validation and a Development Host smoke test, build a VSIX, document coverage and configure CI.                                           |

## Design decisions

- Bundle the extension and webview independently. Keep analysis and protocol types free of VS Code and React.
- Use relative paths in analysis snapshots and exports. Resolve navigation against the active snapshot in the extension.
- Discover and analyze read-only. Never execute configuration or route source. Skip symlinks and operate within trusted local workspaces.
- Cache unchanged source observations. Debounce filesystem events and discard superseded analysis.
- Represent layout ancestry as filesystem structure. Identify advanced branches whose runtime behavior requires more context.

## Current checkpoint

Milestones 1–6 verified. pnpm check passed 19 tests. Development Host smoke verified live updates, Problems and configurable CodeLens. Visual checks used dark and High Contrast Light themes, including API method evidence. Export Route Report wrote a schema v1 JSON file through the save dialog, and the output was inspected. Next verify packaging, improve high-contrast inline code legibility and finish distribution documentation.
