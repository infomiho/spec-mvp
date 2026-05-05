# spec-mvp

A self-contained playground demonstrating the Wasp TS-spec import-form
transform, isolated from any Wasp code.

## What it does

Given a `main.wasp.ts` that uses idiomatic TypeScript imports for ext-import
positions:

```ts
import { createApp } from "./wasp-config/index.js";

import MainPage from "./src/MainPage";
import { getTasks } from "./src/operations";
import { archive as archiveTask } from "./src/operations";
import * as ops from "./src/operations";

const app = createApp();

app.page("MainPage", { component: MainPage });
app.query("getTasks", { fn: getTasks });
app.action("archiveTask", { fn: archiveTask });
app.action("logout", { fn: ops.logout });

export const decls = app.decls;
```

`pipeline/extract-execute.ts` produces:

1. `output/main.wasp.evaluated.ts` — the source with each `./src/*` import
   replaced by inline ExtImport descriptor consts (and the wasp-config path
   rebased so it resolves from `output/`).
2. `output/decls.json` — the result of dynamic-importing the evaluated file
   and serialising its exported `decls`.

## Running

```sh
npm install
npm run analyze
```

## Try edits

- Change `MainPage.tsx` to a named export and update `main.wasp.ts` to
  `import { MainPage }`. Re-run; the descriptor flips from `importDefault`
  to `import`.
- Add a new operation in `src/operations.ts`, use it via any of the four
  import shapes. Re-run; new decl appears.

## tsconfig

`tsconfig.wasp.json` (IDE-side) uses bundler resolution and maps `@src/*`
to `src/*` so import-form `main.wasp.ts` resolves real user modules in
editors. The pipeline doesn't touch that config — it parses `main.wasp.ts`
as text via `ts.createSourceFile`.

## What's NOT here

- Code generation (no React/Node app from `decls.json`).
- Wasp-specific decl types beyond page/query/action.
- Diagnostics for malformed imports.
- Decl-name collision detection.
