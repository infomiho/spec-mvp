// Real server-side functions. Both named exports — the kind the import-form
// transform must handle correctly. Like MainPage.tsx, the pipeline doesn't
// load these; the IDE does.

export function getTasks(): { id: number; title: string }[] {
  return [{ id: 1, title: "Buy groceries" }];
}

export function archive(taskId: number): void {
  void taskId;
}

export function logout(): void {
  // pretend this clears a session
}
