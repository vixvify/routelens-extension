# Security

Report suspected security issues privately through **Security → Report a vulnerability** on the repository when private vulnerability reporting is available. If that option is unavailable, open a public issue asking for a private contact channel and keep the technical details for that channel.

Include the RouteLens version, VS Code version, platform, expected behavior, and a description based on a minimal fixture. Remove source code, credentials, environment files, personal information, and private repository paths.

RouteLens is a workspace extension. It uses VS Code Workspace Trust, parses inspected files without executing them, and loads the Webview from bundled assets. A Webview source-navigation request must match a source location in the active analysis snapshot. Reports use the model's relative paths and evidence.
