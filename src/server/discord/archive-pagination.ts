export type ArchiveCursor = {
  newestMessageId?: string;
  observedHead?: string | null;
  catchupObservedHead?: string | null;
  lastPolledAt?: number;
  historyPolledAt?: number;
  catchupBefore?: string;
  catchupHead?: string;
  historyBefore?: string;
  historyCutoff?: string;
  historyComplete?: boolean;
  historyCompletedAt?: string;
};

type MessageIdentity = { id: string; timestamp: string };

/** Walk backward from a frozen head to the prior high-water mark: never skip a busy gap. */
export function advanceCatchup(cursor: ArchiveCursor, messages: MessageIdentity[]): ArchiveCursor {
  const sorted = [...messages].sort((a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : 1);
  const oldest = sorted[0]?.id;
  const head = cursor.catchupHead ?? sorted.at(-1)?.id ?? cursor.newestMessageId;
  const reached = !oldest || messages.length < 100 || !cursor.newestMessageId || BigInt(oldest) <= BigInt(cursor.newestMessageId);
  return reached
    ? { ...cursor, newestMessageId: head, catchupHead: undefined, catchupBefore: undefined }
    : { ...cursor, catchupHead: head, catchupBefore: oldest };
}

export function advanceHistory(cursor: ArchiveCursor, messages: MessageIdentity[]): ArchiveCursor {
  const oldest = [...messages].sort((a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : 1)[0];
  return {
    ...cursor,
    historyBefore: oldest?.id ?? cursor.historyBefore,
    historyComplete: !oldest || messages.length < 100 || Date.parse(oldest.timestamp) <= Date.parse(cursor.historyCutoff!),
  };
}
