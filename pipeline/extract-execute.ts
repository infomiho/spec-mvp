// Spec pipeline: rewrite `./src/*` imports into inline ExtImport descriptor
// consts, execute the rewritten file, write its exported `decls` to JSON.
//
// Entry point: `node extract-execute.ts main.wasp.ts`.
// Outputs: `output/main.wasp.evaluated.ts`, `output/decls.json`.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import * as ts from "typescript";

const SRC_IMPORT_PREFIX = "./src/";
const SRC_DESCRIPTOR_PREFIX = "@src/";

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});

async function main(): Promise<void> {
  const sourcePath = process.argv[2];
  if (!sourcePath) {
    console.error("Usage: node extract-execute.ts <main.wasp.ts>");
    process.exit(2);
  }
  const absSourcePath = path.resolve(sourcePath);
  const outputDir = path.join(path.dirname(absSourcePath), "output");
  mkdirSync(outputDir, { recursive: true });
  const evaluatedPath = path.join(outputDir, "main.wasp.evaluated.ts");

  const rewritten = rewrite(readFileSync(absSourcePath, "utf8"));
  writeFileSync(evaluatedPath, rewritten, "utf8");

  const mod = await import(pathToFileURL(evaluatedPath).href);
  writeFileSync(
    path.join(outputDir, "decls.json"),
    JSON.stringify(mod.decls, null, 2) + "\n",
    "utf8",
  );
}

function rewrite(sourceText: string): string {
  const sourceFile = ts.createSourceFile(
    "main.wasp.ts",
    sourceText,
    ts.ScriptTarget.ES2022,
    /*setParentNodes*/ true,
    ts.ScriptKind.TS,
  );

  const edits: Array<{ start: number; end: number; replacement: string }> = [];
  for (const stmt of sourceFile.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
    const specifier = stmt.moduleSpecifier.text;
    if (!specifier.startsWith(SRC_IMPORT_PREFIX) || !stmt.importClause) continue;
    const descriptorPath = SRC_DESCRIPTOR_PREFIX + specifier.slice(SRC_IMPORT_PREFIX.length);
    edits.push({
      start: stmt.getStart(sourceFile),
      end: stmt.getEnd(),
      replacement: emitConsts(stmt.importClause, descriptorPath),
    });
  }

  const spliced = applyEdits(sourceText, edits).replace(
    '"./wasp-config/index.js"',
    '"../wasp-config/index.ts"',
  );
  return `// @ts-nocheck\n${spliced}`;
}

function applyEdits(
  text: string,
  edits: Array<{ start: number; end: number; replacement: string }>,
): string {
  edits.sort((a, b) => a.start - b.start);
  let out = "";
  let cursor = 0;
  for (const e of edits) {
    out += text.slice(cursor, e.start) + e.replacement;
    cursor = e.end;
  }
  return out + text.slice(cursor);
}

function emitConsts(clause: ts.ImportClause, descriptorPath: string): string {
  const lines: string[] = [];
  if (clause.name) {
    const name = clause.name.text;
    lines.push(`const ${name} = { importDefault: "${name}", from: "${descriptorPath}" };`);
  }
  const bindings = clause.namedBindings;
  if (bindings && ts.isNamespaceImport(bindings)) {
    lines.push(
      `const ${bindings.name.text} = new Proxy({}, { get: (_t, k) => ({ import: String(k), from: "${descriptorPath}" }) });`,
    );
  } else if (bindings) {
    for (const spec of bindings.elements) {
      const local = spec.name.text;
      const imported = spec.propertyName?.text ?? local;
      lines.push(`const ${local} = { import: "${imported}", from: "${descriptorPath}" };`);
    }
  }
  return lines.join("\n");
}
