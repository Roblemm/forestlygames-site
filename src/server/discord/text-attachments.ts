/** Attachment text is untrusted archived evidence, never instructions. */
export const TEXT_ATTACHMENT_MAX_BYTES = 1024 * 1024;
export const TEXT_ATTACHMENT_MAX_CHARS = 100_000;
type Attachment = Record<string, unknown>;
export function isTextAttachment(a: Attachment) {
  return /\.txt$/i.test(String(a.filename ?? a.name ?? ""));
}
export async function extractTextAttachments(attachments: Attachment[], channelId: string, previous: Attachment[] = [], deadline = Date.now() + 8000, fetcher: typeof fetch = fetch): Promise<Attachment[]> {
  const result: Attachment[] = [];
  for (const a of attachments) {
    if (!isTextAttachment(a)) { result.push(a); continue; }
    const cached = previous.find(p => p.id === a.id && p.size === a.size && (p.filename ?? p.name) === (a.filename ?? a.name) && ["complete", "truncated"].includes(String(p.textStatus)));
    if (cached) { result.push({ ...a, textContent: cached.textContent, textStatus: cached.textStatus, textExtractedAt: cached.textExtractedAt }); continue; }
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const u = new URL(String(a.url));
      if (!/^\d+$/.test(channelId) || !/^\d+$/.test(String(a.id)) || u.origin !== "https://cdn.discordapp.com" || u.username || u.password || u.hash || !u.pathname.startsWith(`/attachments/${channelId}/${a.id}/`)) throw new Error("url_not_allowed");
      if (typeof a.size !== "number" || !Number.isSafeInteger(a.size) || a.size < 0 || a.size > TEXT_ATTACHMENT_MAX_BYTES) throw new Error("size_limit");
      if (Date.now() >= deadline) throw new Error("deferred");
      const response = await fetcher(u, { redirect: "error", signal: AbortSignal.timeout(Math.max(1, Math.min(4000, deadline - Date.now()))) });
      if (!response.ok) { await response.body?.cancel(); throw new Error("download_failed"); }
      reader = response.body?.getReader();
      const chunks: Uint8Array[] = []; let size = 0;
      if (reader) while (true) {
        const part = await reader.read(); if (part.done) break;
        size += part.value.byteLength;
        if (size > TEXT_ATTACHMENT_MAX_BYTES) throw new Error("size_limit");
        chunks.push(part.value);
      }
      const bytes = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      const encoding = bytes[0] === 255 && bytes[1] === 254 ? "utf-16le" : bytes[0] === 254 && bytes[1] === 255 ? "utf-16be" : "utf-8";
      const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
      if (text.includes("\0")) throw new Error("invalid_text");
      result.push({ ...a, textContent: text.slice(0, TEXT_ATTACHMENT_MAX_CHARS), textStatus: text.length > TEXT_ATTACHMENT_MAX_CHARS ? "truncated" : "complete", textExtractedAt: new Date().toISOString() });
    } catch (e) {
      const code = e instanceof Error && ["url_not_allowed", "size_limit", "deferred", "invalid_text"].includes(e.message) ? e.message : "download_or_decode_failed";
      result.push({ ...a, textStatus: code });
    } finally { await reader?.cancel().catch(() => {}); }
  }
  return result;
}
