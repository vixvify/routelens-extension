# Contributing to RouteLens

Use Node.js 24 LTS, pnpm 10.28.2, and a desktop installation of VS Code. Run `pnpm install --frozen-lockfile` at the repository root, then use the **Run RouteLens** launch configuration to inspect the example project.

- `pnpm check` runs formatting checks, linting, type checks, fixture tests, and builds.
- `pnpm test:watch` runs Vitest in watch mode.
- `pnpm format` formats the workspace.
- `pnpm test:host` runs the editor smoke test after a build. Set `ROUTELENS_VSCODE_EXECUTABLE` to your VS Code executable.
- `pnpm package:vsix` writes a locally installable VSIX in `.artifacts/`.

Keep core analysis independent of VS Code and React. Add a minimal fixture or temporary-workspace test when changing route or export resolution. Confirm that warnings describe uncertainties and errors identify structural conflicts. Keep navigation and reports tied to analyzed relative paths.

Use small Conventional Commits. In the PR, describe observable changes, the checks you ran, and any changed support limits. Remove sensitive information from project examples and issue attachments.
