# RouteLens

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

RouteLens is a local VS Code inspector for Next.js App Router projects. It reads the filesystem and TypeScript syntax to show public route patterns, layout ancestry, and HTTP method exports. You can inspect a project without installing its dependencies or starting its development server.

## Install and use

RouteLens targets VS Code desktop 1.95 or newer. Build the VSIX from this repository, then run **Extensions: Install from VSIX…** and choose `.artifacts/routelens-0.1.1.vsix`. The package uses a local development publisher identifier.

1. Open a trusted workspace with a Next.js project.
2. Open the Command Palette with **Ctrl+Shift+P** or **Cmd+Shift+P** and run **RouteLens: Open Inspector**.
3. In **Overview**, paste a path or URL into **Trace URL** to see parameters, layouts and source. Expand a row in **Layout impact** to browse pages under that layout.
4. Use **Explorer** to search all routes, **Pages** to browse pages, **Graph** to trace relationships, and **API** to inspect individual HTTP exports.
5. Select a route and open **Find links**. Filter references by file, call or path. Click a result to jump to the expression, or choose **Rescan** after editing. Possible matches can include unrelated pathname strings.

### Inspect a page or endpoint

In **Pages**, select a page and open **Components**. Expand a module to jump to its imports or choose **Open graph** to pan, zoom and inspect the local import graph. **Client only** narrows it to client entries, their imports and shared modules. The graph follows source files, so an edge alone cannot tell you whether a component rendered.

Open **Metadata** to compare supported declarations from the root layout through the page. Click a line to jump to the declaration. RouteLens marks unresolved expressions and identifies `generateMetadata` without executing it.

In **API**, select a method and open **Consumers** to find matching fetch or Axios calls. Click a request file to open the call site. Where an import chain leads to a page, the page is linked too. Switch methods on the same endpoint to filter the results without rescanning. Method and path uncertainty are marked explicitly. **Rescan** updates dependencies after editing ordinary modules.

Try these views on `/dashboard/users/[id]` and `PATCH /api/users/[id]` in the F5 demo.

The RouteLens Activity Bar view shows App Router folders, groups, pages, handlers, and special files. It offers quick search through **RouteLens: Go to Route**. Saved edits refresh the analysis. Use **RouteLens: Refresh Analysis** to rescan project metadata or **RouteLens: Select Project** to switch projects.

- **RouteLens: Find Routes for Current File** lists routes associated with the active page, layout, handler, or other App Router convention file. It is also available in the editor context menu.
- **RouteLens: Find Route by URL** resolves a concrete URL such as `/dashboard/users/42` and displays matched parameters before opening the source.
- **RouteLens: Find Links to This Route** finds local source references and opens them at the matching expression. Start from the Command Palette, the route tree, or the route details panel.

Use **RouteLens: Export Route Report** to save a versioned JSON snapshot containing routes, explicit methods, layout relationships, diagnostics, and observations. Source paths are relative to the selected project. RouteLens shows findings in **Problems** and adds CodeLens annotations once the inspector or tree activates analysis. Set `routelens.codeLens.enabled` to `false` to hide the annotations.

## Supported conventions

| Area           | Support                                                                                                                                                     |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discovery      | `app/`, `src/app/`, nested projects, and multi-root workspaces. A root `app/` takes precedence over `src/app/`.                                             |
| Route patterns | Static, dynamic, catch-all, optional catch-all, route groups, private folders, and encoded leading underscores.                                             |
| Special files  | `page`, `layout`, `template`, `loading`, `error`, `global-error`, `not-found`, `default`, and `route`; default extensions `.tsx`, `.ts`, `.jsx`, and `.js`. |
| Layouts        | Filesystem ancestry, independent root layouts, and associated special files.                                                                                |
| HTTP methods   | Explicit local function and variable exports and named local aliases for GET, POST, PUT, PATCH, DELETE, HEAD, and OPTIONS.                                  |
| Rendering      | Source observations for client directives, segment configuration, `generateStaticParams`, and calls to supported named Next.js imports.                     |
| Diagnostics    | Confirmed route conflicts, unresolved patterns, ambiguous special files, and incomplete HTTP export or configuration analysis.                              |

## Known limitations

- Named slots are shown as structural branches. Slot fallbacks are listed where discovered. Interception markers are identified and their target URLs remain unresolved.
- Runtime layout composition, routing configuration such as rewrites, redirects and base paths, build output, and runtime rendering modes are outside the static route model. Page extensions are recognized from a literal array in an exported config object or simple local constant. Opaque configuration falls back to the default extensions with a warning.
- Re-exports across module boundaries, wildcard exports, and imported handlers may be partial. Next.js may supply methods automatically. Rendering observations show file-level evidence.
- Analysis covers local App Router projects. Pages Router and Middleware or Proxy matcher inspection are deferred. VS Code Workspace Trust controls activation. Linked directories and files are skipped.
- HTTP and rendering syntax inspection covers JS and TS source files up to 1 MiB. Non-JS/TS conventions configured by a literal extension can be detected structurally.

See `docs/routing-support.md` for details on URL projection, evidence, and analysis boundaries.

## Develop and package

Use Node.js 24 LTS, pnpm 10.28.2, and VS Code desktop.

```sh
pnpm install --frozen-lockfile
pnpm check
```

Choose **Run RouteLens** in VS Code's Run and Debug view and press **F5**. The Extension Development Host opens `examples/demo`. Run **RouteLens: Open Inspector** in that window.

For local packaging and installation, run

```sh
pnpm package:vsix
code --install-extension .artifacts/routelens-0.1.1.vsix
```

Set `ROUTELENS_VSCODE_EXECUTABLE` to the desktop executable path and run `pnpm test:host` after a build to run the smoke test in an isolated profile. On Windows, use the path to `Code.exe`.

## Architecture

| Path                        | Responsibility                                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| `packages/core`             | Node filesystem discovery, route projection, diagnostics, TypeScript AST analysis, and report schema. |
| `packages/extension`        | VS Code commands, tree, CodeLens, Problems, watching, safe source navigation, and Webview hosting.    |
| `packages/ui`               | React, Tailwind CSS, and React Flow inspector compiled by Vite.                                       |
| `examples`, `tests`, `docs` | Demo project, fixtures and verification, and support documentation.                                   |

RouteLens runs within VS Code, reads source locally, and has no telemetry, external service, or project runtime dependency. It writes a report only when you choose a destination.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md)
for the development workflow and contribution guidelines.

## Security

See [SECURITY.md](SECURITY.md) for guidance on privately
reporting security vulnerabilities.

## License

RouteLens is licensed under the Apache License, Version 2.0.

See [LICENSE](LICENSE) and [NOTICE](NOTICE) for details.

Copyright (c) 2026 RouteLens contributors.
