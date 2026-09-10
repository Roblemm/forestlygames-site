type Cursor = { version: 1; scope: string; timestamp: string; id: string; snapshot: string };
export function readCursor(value: string | undefined, scope: string): Cursor | null {
  if (!value) return null;
  try {
    const cursor = JSON.parse(decodeURIComponent(atob(value))) as Cursor;
    if (cursor.version !== 1 || cursor.scope !== scope || !/^\d+$/.test(cursor.id) ||
      !Number.isFinite(Date.parse(cursor.timestamp)) || !Number.isFinite(Date.parse(cursor.snapshot))) throw new Error();
    return cursor;
  } catch { throw new Error("Invalid cursor or changed filters. Start a new query."); }
}
export function messagePage(rows: Record<string, unknown>[], limit: number, scope: string, snapshot: string) {
  const hasMore = rows.length > limit;
  const selected = rows.slice(0, limit);
  const last = selected.at(-1);
  const nextCursor = hasMore && last ? btoa(encodeURIComponent(JSON.stringify({
    version: 1, scope, snapshot, timestamp: String(last.paginationTimestamp), id: String(last.id),
  } satisfies Cursor))) : null;
  return { messages: selected.map((row) => {
    const message = { ...row };
    delete message.paginationTimestamp;
    return message;
  }), count: selected.length, hasMore, nextCursor, snapshot,
    consistency: "Continue with identical filters. New archive inserts after snapshot are excluded; concurrent edits can change search membership." };
}
