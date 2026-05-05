// Real React component. The pipeline never loads this file (the @src/* stub
// host returns synthetic `any`-typed modules), but the IDE follows the
// `paths` mapping in tsconfig.json and gets real types when hovering on
// `MainPage` inside main.wasp.ts.

export default function MainPage() {
  return (
    <main>
      <h1>Hello from the MVP</h1>
    </main>
  );
}
