import assert from "node:assert/strict";
import { test } from "node:test";
import { extractTextAttachments, TEXT_ATTACHMENT_MAX_BYTES, TEXT_ATTACHMENT_MAX_CHARS } from "./text-attachments";
const attachment = { id: "456", filename: "notes.TXT", size: 5, url: "https://cdn.discordapp.com/attachments/123/456/notes.TXT?ex=signed" };
test("archives UTF-8 TXT without changing other attachments and reuses successful contents", async () => {
  let calls = 0;
  const fetcher = (async (_url, init) => { calls++; assert.equal(init?.redirect, "error"); return new Response("hello"); }) as typeof fetch;
  const result = await extractTextAttachments([attachment, { filename: "video.mp4" }], "123", [], Date.now()+8000, fetcher);
  assert.equal(result[0].textContent, "hello"); assert.equal(result[0].textStatus, "complete");
  assert.deepEqual(result[1], { filename: "video.mp4" });
  await extractTextAttachments([attachment], "123", result, Date.now()+8000, fetcher);
  assert.equal(calls, 1);
});
test("rejects arbitrary hosts, mismatched attachment paths and oversized declarations without fetching", async () => {
  const fetcher = (async () => { throw new Error("must not fetch"); }) as typeof fetch;
  for (const url of ["https://example.com/a.txt", "https://cdn.discordapp.com/attachments/999/456/notes.txt"]) {
    const [r] = await extractTextAttachments([{...attachment,url}], "123", [], Date.now()+8000, fetcher); assert.equal(r.textStatus, "url_not_allowed");
  }
  const [r] = await extractTextAttachments([{...attachment,size:TEXT_ATTACHMENT_MAX_BYTES+1}], "123", [], Date.now()+8000, fetcher); assert.equal(r.textStatus, "size_limit");
});
test("enforces streamed size, marks truncation and does not fail the message on download errors", async () => {
  const run = (body: BodyInit) => extractTextAttachments([attachment], "123", [], Date.now()+8000, (async () => new Response(body)) as typeof fetch);
  assert.equal((await run(new Uint8Array(TEXT_ATTACHMENT_MAX_BYTES+1)))[0].textStatus, "size_limit");
  const [r] = await run("a".repeat(TEXT_ATTACHMENT_MAX_CHARS+1)); assert.equal(r.textStatus,"truncated"); assert.equal(String(r.textContent).length,TEXT_ATTACHMENT_MAX_CHARS);
  assert.equal((await run(new Uint8Array([255])))[0].textStatus,"download_or_decode_failed");
  const [failed] = await extractTextAttachments([attachment], "123", [], Date.now()+8000, (async () => new Response("expired", {status:403})) as typeof fetch); assert.equal(failed.textStatus,"download_or_decode_failed");
});
test("supports UTF-16 BOM and defers when the batch budget expires", async () => {
  const [r] = await extractTextAttachments([attachment], "123", [], Date.now()+8000, (async () => new Response(new Uint8Array([255,254,104,0,105,0]))) as typeof fetch); assert.equal(r.textContent,"hi");
  const [d] = await extractTextAttachments([attachment], "123", [], 0); assert.equal(d.textStatus,"deferred");
});
