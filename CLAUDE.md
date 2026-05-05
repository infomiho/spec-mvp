# spec-mvp - Context for Claude

A throwaway playground that demonstrates the Wasp TS-spec import-form transform,
isolated from the actual Wasp codebase. The point is to get the core pipeline
shape right in a tight feedback loop, then port the patterns back into Wasp.

## What problem this solves

Wasp users today write external imports as inert object literals in `main.wasp.ts`:

```ts
const mainPage = app.page("MainPage", {
  component: { importDefault: "MainPage", from: "@src/MainPage" },
});
```

Goal: accept idiomatic TypeScript imports instead.

```ts
import MainPage from "./src/MainPage";
const mainPage = app.page("MainPage", { component: MainPage });
```

This requires a build-time rewrite that replaces each `./src/*` import binding
with an inline `{ importDefault | import, from }` descriptor object, then runs
the rewritten source so `app.<method>` calls produce a `decls` map that gets
serialised to JSON.

User code under `./src/*` is **never executed** during spec analysis. The
rewritten file imports nothing from `./src/*` — those bindings have been turned
into plain object literals.

## Bigger picture (Wasp issues)

- [#3703](https://github.com/wasp-lang/wasp/issues/3703) - ergonomic imports in TS spec.
- [#3702](https://github.com/wasp-lang/wasp/issues/3702) - TS plugin / LSP for the spec (sequential to #3703, supplemental DX).
- [PR #4076](https://github.com/wasp-lang/wasp/pull/4076) - new spec API skeleton (parts-based; not yet merged when this MVP was built).

The MVP roughly corresponds to PRD slices 03–05 (default + named + aliased +
namespace lowering) plus slice 06 (rewrite emission) and slice 07 (execution).

## Architecture decisions (the load-bearing ones)

### 1. The user's source owns its lifecycle

`main.wasp.ts` imports `createApp`, calls it, runs the user's `app.<method>`
calls, and exports `decls`. The pipeline doesn't inject any of that — its only
edits are the `./src/*` imports and one path rebase for the wasp-config import
(needed because the rewritten file lives in `output/` and the user's import is
written relative to the project root).

This mirrors real Wasp: the rewritten file is self-contained, exports its
result, and the pipeline reads that export. There is no shared module state
between the pipeline and `wasp-config`.

### 2. `ExtImport` widened to admit functions

`wasp-config/index.ts` widens the type to:

```ts
export type ExtImport =
  | { import: string; from: `@src/${string}` }
  | { importDefault: string; from: `@src/${string}` }
  | ((...args: any[]) => any);
```

Without the function variant, real component / function bindings (e.g.
`MainPage: () => Element`) aren't assignable to ext-import parameters and the
IDE redlines `main.wasp.ts`. The index-signature variant
(`{ [key: string]: any }`) is **deliberately not** included — it would silence
typo-detection on partial descriptor objects, which is a useful guard.

### 3. Namespace imports become a Proxy

`import * as ops from "./src/operations"` is rewritten to:

```ts
const ops = new Proxy({}, { get: (_t, k) => ({ import: String(k), from: "@src/operations" }) });
```

Any property access (e.g. `ops.logout`) yields a fresh descriptor at runtime.
This avoids pre-scanning property accesses across the source — the namespace
binding "knows" how to produce a descriptor on demand.

### 4. Two outputs: rewritten TS + structured JSON

- `output/main.wasp.evaluated.ts` — the rewritten source. Useful for visual
  sanity-check; also what the pipeline dynamic-imports to populate `decls`.
- `output/decls.json` — `app.decls` after the rewritten file executes, the
  shape Wasp's Haskell side ultimately consumes.

## Pipeline stages (`pipeline/extract-execute.ts`)

1. **Read** the entry source from `process.argv[2]`.
2. **Parse** it as a single `ts.SourceFile` (no `ts.Program`, no
   `TypeChecker`).
3. **Collect edits** — for each top-level `ImportDeclaration` whose specifier
   starts with `./src/`, emit the descriptor const(s) as plain text. One
   default + N named bindings produce N+1 consts; namespace bindings become
   one Proxy const.
4. **Splice** edits into the source text. After splicing, swap
   `"./wasp-config/index.js"` to `"../wasp-config/index.ts"` so the rewritten
   file (in `output/`) can resolve it.
5. **Write** to `output/main.wasp.evaluated.ts`.
6. **Dynamic-import** the evaluated file. It runs the user's `app.*` calls,
   which populate `app.decls`, which it exports.
7. **Write** the imported `decls` to `output/decls.json`.

## Files

- `main.wasp.ts` — the input. Calls `createApp()`, uses all four import
  shapes, exports `decls`.
- `wasp-config/index.ts` — minimal local mock of the Wasp public API.
  Defines `createApp()` and the `ExtImport` / `PageConfig` / `QueryConfig` /
  `ActionConfig` types. Lives in its own directory to mirror real Wasp's
  package layout (in production it'd be under `node_modules/wasp-config/`).
- `src/MainPage.tsx`, `src/operations.ts` — real React component / server
  functions. The pipeline never loads them; the IDE does, via the `@src/*`
  path map in `tsconfig.wasp.json`.
- `pipeline/extract-execute.ts` — the pipeline (~100 lines). Single file,
  parser + text splice + dynamic import, no `ts.Program`.
- `tsconfig.json`, `tsconfig.src.json`, `tsconfig.wasp.json` — solution-style
  user-facing configs. The Wasp-spec project has bundler resolution, JSX,
  DOM libs, and `@src/* -> ./src/*` paths so `main.wasp.ts` resolves in
  editors.
- `pipeline/tsconfig.json` — separate config scoping the pipeline file.
- `output/` — generated artifacts. Not committed; regenerated each run.

## Run / verify

```sh
npm install
npm run analyze   # writes output/main.wasp.evaluated.ts + output/decls.json
npm run typecheck:user
npm run typecheck:pipeline
```

Last verified state: all four import shapes lower correctly. `decls.json`
has 4 entries (page MainPage, query getTasks, action archiveTask via alias,
action logout via namespace).

## What's deliberately NOT here

- Code generation (no React/Node app from decls.json).
- Wasp-specific decl types beyond page/query/action (route, api, job, crud,
  auth, server, client, db, websocket — all out of scope).
- Diagnostics for malformed shapes (`WASP-IMP-001` mixed-use, `WASP-IMP-002`
  non-`@src/*`, `WASP-IMP-003` `import type`, `WASP-IMP-004` indirection).
  Happy path only.
- Decl-name collision detection.
- Snapshot zero-diff invariant test.
- Haskell glue.
- TypeChecker-driven discovery of ext-import positions. The naive rewriter
  assumes every `./src/*`-imported binding is destined for an ext-import
  slot. For a richer wasp-config with non-ext-import slots, this would need
  to grow back into the typechecker-based shape (see "Reintegration" below).

## Failed approaches worth remembering

### Ambient `declare module "@src/*"` with `export = any`

Idea: ship a wildcard ambient module declaration in `wasp-config` that types
every `@src/*` import as `any`. The IDE wouldn't load real src files, matching
the build's view exactly. Cheaper config, no `@src/*` path map, no `ExtImport`
widening.

Why it fails: TypeScript validates named imports against actually-declared
exports even when the module is `any`-typed. A wildcard ambient declaration
**cannot** declare arbitrary names. So `import { MainPage } from "@src/X"`
errors with TS2305 ("Module has no exported member 'MainPage'"). Default and
namespace imports work; named imports don't. Since users naturally write
`import { MainPage }` for named-export src code, the limitation is fatal.

### Index-signature variant on `ExtImport`

Idea: widen `ExtImport` further with `| { [key: string]: any }` so arbitrary
objects also pass type-check at ext-import positions.

Why dropped: makes typo-checking on the descriptor object form too loose.
`{ from: 42, importDefault: "X" }` would pass type-check (it's an object).
The function-only widening keeps typo detection working. No current
ext-import positions genuinely need raw-object widening.

### Module-level `decls` registry shared between pipeline and wasp-config

Earlier iteration: `wasp-config/index.ts` exported a mutable `decls` object;
the rewritten file's `app.<method>` calls pushed into it; the pipeline read
it via static import. Fewer moving parts but a spooky side channel between
two files that pretend to be unrelated.

Replaced with: `createApp()` returns a fresh instance with its own `decls`;
`main.wasp.ts` exports it; the pipeline reads it off the dynamic-import
result. Each run is self-contained; no shared mutable state.

## Reintegration with Wasp (next step)

Once this MVP shape is approved, the patterns port back into
`waspc/data/packages/wasp-config/src/spec-pipeline/`:

- The decl walker / descriptor extractor should use the same
  `app.<method>(name, config)` recognition pattern from this MVP.
- The rewrite step in real Wasp uses `program.emit({ before: [transformer] })`
  to produce executable JS, not raw text splicing. The MVP's text-splice
  approach is a deliberate simplification to keep the pipeline tiny; real
  Wasp needs the transformer pipeline because user spec files can have
  full TS syntax that text splicing can't handle.
- `tsconfig.wasp.json` in `data/Cli/starters/ts-minimal/` should match the
  IDE-side config here (paths, jsx, moduleResolution, esModuleInterop).
- `ExtImport` widening lives in
  `data/packages/wasp-config/src/legacy/publicApi/tsAppSpec.ts`.

The PRD's slice 07 (mapping-layer collision rules) and slice 08 (per-position
type widening) are still open. The MVP's `ExtImport` is the simplest
widening; per-position widening would tighten types at each call site (e.g.,
`Page.component: ExtImport | ComponentType<any>`) but is not needed to ship.
