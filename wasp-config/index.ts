// A tiny mock of the wasp-config public surface, vendored locally so the
// MVP has zero external Wasp dependencies. Real wasp-config has ~14 decl
// types; here we only define page/query/action — enough to demonstrate
// each accepted import shape.

export type ExtImport =
  | { import: string; from: `@src/${string}` }
  | { importDefault: string; from: `@src/${string}` }
  // The function variant lets imported bindings (React components, server
  // functions) type-check at ext-import positions in the IDE. The transform
  // replaces them with descriptor objects before runtime.
  | ((...args: any[]) => any);

export type PageConfig = { component: ExtImport };
export type QueryConfig = { fn: ExtImport };
export type ActionConfig = { fn: ExtImport };

export type Decl = { name: string; config: unknown };
export type DeclMap = Record<"page" | "query" | "action", Decl[]>;

export type App = {
  page(name: string, config: PageConfig): void;
  query(name: string, config: QueryConfig): void;
  action(name: string, config: ActionConfig): void;
  decls: DeclMap;
};

export function createApp(): App {
  const decls: DeclMap = { page: [], query: [], action: [] };
  return {
    page(name, config) { decls.page.push({ name, config }); },
    query(name, config) { decls.query.push({ name, config }); },
    action(name, config) { decls.action.push({ name, config }); },
    decls,
  };
}
