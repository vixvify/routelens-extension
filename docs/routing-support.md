# Routing support

## Discovery and sources

Discovery walks local workspace roots and recognizes a package manifest that declares Next.js or a recognized Next configuration file. It skips generated and hidden directories during project discovery. It analyzes the selected project's root `app/` or `src/app/`, in that order. Route groups are removed from projected public paths. Private folder branches are skipped. Ordinary components and utilities cannot create a route.

Route IDs are project-relative convention file paths. A route's filesystem directory and its URL pattern are separate fields. Dynamic parameters keep their names and distinguish single, required catch-all, and optional catch-all forms. Patterns describe App Router file conventions before application configuration such as rewrites or a base path.

## Layouts and advanced branches

Each page's chain is built from layout files in its own filesystem ancestry. The first entry is the nearest applicable branch's root layout, when present. Route handlers have an empty page layout chain. Special files are structural evidence for the branch. Whether a boundary activates depends on Next.js runtime behavior.

Parallel directories are named slots. They are omitted from the URL pattern and shown in the filesystem tree and graph. Slot inventory includes a colocated `default` file when present. Slot entries are excluded from primary route conflict detection. The inspector leaves composition and fallback resolution to Next.js.

An intercepting branch retains its marker and relative source path with an unresolved projected URL. RouteLens does not pair it to an intercepted page or simulate navigation state.

## Source evidence

HTTP methods come from local, explicitly named value exports in handler files. The AST inspection covers function declarations, handler-valued variable declarations, and statically bound local aliases. RouteLens does not follow cross-file exports, execute wrappers, or infer Next.js auto-implemented methods. Unresolved names and wildcard exports carry partial-analysis diagnostics.

Rendering observations include client directives, explicit `generateStaticParams`, recognized segment settings, and named calls imported from `next/headers`, `next/server`, or `next/cache`. A same-named local binding makes a named-call observation inconclusive. Literal values are recorded for recognized settings where safe. Configuration code, arbitrary initializers, and import graphs are not evaluated.

The inspector supports literal `pageExtensions` arrays in exported ES module or CommonJS objects, including a simple constant that holds the object. Opaque or computed configuration produces a warning and the default JS and TS extensions are used. This analysis is independent of the Next.js build.

## Navigation lookup

URL lookup accepts a root-relative path or HTTP(S) URL. It matches the pathname, gives static segments precedence over dynamic and catch-all segments, and displays any competing primary matches. Page Inspector lists App Router pages, including named slots and unresolved branches visible in Route Explorer.

Find links recognizes next/link, anchors, form actions, local Next.js router calls (push, replace, prefetch), redirects, history updates, location changes, fetch and default Axios method calls. API results cover the endpoint across methods. The parser follows simple local constants, pathname objects, concatenation, conditional branches and whole-segment substitutions with a fixed segment. Dynamic and catch-all templates, conditional targets, ambiguous matches, menu href properties and otherwise unverified pathname literals are marked possible. A literal inside a wrapper or config file can be useful evidence even when there is no resolvable call site.

The search runs on demand over readable JS and TS files up to 1 MiB in the selected project, including unsaved edits to existing files. It caches unchanged files and skips hidden, generated, linked, public, and separately detected project directories. It does not resolve module imports, arbitrary wrappers, relative destinations, locale prefixes or runtime data. Select Rescan to reread the current project. A zero count cannot establish that a route is unused.

Overview traces the pathname of a local path or pasted HTTP(S) URL before rewrites, using the same matcher as the command. The initial example fills dynamic segments with a sample value. Layout impact counts discovered page files beneath each layout, including slot branches. The same page can appear under several nested layouts.

## Updates and reports

Changes in the selected App Router directory are debounced, and unchanged AST results are cached for subsequent scans. Project metadata changes can trigger rediscovery. The source list, CodeLens, and Problems use the latest available analysis snapshot.

The API Inspector gives each explicit HTTP export its own row. Select a method to view its source location. Route Details displays one applicable section at a time. The graph displays up to 90 route entries per page with their structural ancestors. Dashed edges connect layouts across groups or slots.

The JSON report uses schema version 1 and stores project metadata, route entries, inventory, slot metadata, source observations, and diagnostics. A source location contains a relative path and one-based line and column. The report contains no complete source files or environment values.
