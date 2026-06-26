import { getDb } from "../../db";
import { projectActivityLog } from "../../db/schema";

const OLLAMA_BASE = process.env.OLLAMA_URL ?? "http://localhost:11434/v1";
const MODEL = process.env.OLLAMA_MODEL ?? "qwen2.5:7b";
const SUMMARY_MODEL = process.env.OLLAMA_SUMMARY_MODEL ?? MODEL;
const EXTRACT_TIMEOUT_MS = Number.parseInt(process.env.OLLAMA_EXTRACT_TIMEOUT_MS ?? "120000", 10);
const CHUNK_SIZE = 20;

export type MessageInput = {
  author: string;
  content: string;
  timestamp: string;
};

export type OpsExtraction = {
  decisions?: Array<{ summary: string; author?: string }>;
  action_items?: Array<{ task: string; assignee?: string; due?: string }>;
  blockers?: Array<{ description: string; affects?: string }>;
  budget_mentions?: Array<{ detail: string; amount?: string }>;
  hiring_needs?: Array<{ role: string; detail?: string }>;
};

async function callOllama(messages: MessageInput[], projectName: string, channelName: string): Promise<OpsExtraction | null> {
  const text = messages.map((m) => `[${m.timestamp}] ${m.author}: ${m.content}`).join("\n");
  const prompt = `You are an ops analyst for a game studio called ForestlyGames. Extract structured information from these Discord messages in the "${channelName}" channel of project "${projectName}".

Messages:
${text}

Reply with ONLY valid JSON, no prose, no markdown fences. Use empty arrays if nothing found:
{"decisions":[{"summary":"...","author":"..."}],"action_items":[{"task":"...","assignee":"...","due":"..."}],"blockers":[{"description":"...","affects":"..."}],"budget_mentions":[{"detail":"...","amount":"..."}],"hiring_needs":[{"role":"...","detail":"..."}]}`;

  let res: Response;
  try {
    res = await fetch(`${OLLAMA_BASE}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.1,
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(EXTRACT_TIMEOUT_MS),
    });
  } catch (error) {
    console.error("[ai-extractor] ollama request failed", error);
    return null;
  }

  if (!res.ok) {
    console.error("[ai-extractor] ollama error", res.status, await res.text().catch(() => ""));
    return null;
  }

  const json = await res.json();
  const raw: string = json.choices?.[0]?.message?.content ?? "{}";
  try {
    return normalizeExtraction(JSON.parse(raw));
  } catch {
    console.error("[ai-extractor] bad json from ollama", raw.slice(0, 200));
    return null;
  }
}

function normalizeExtraction(value: unknown): OpsExtraction {
  const source = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const list = (key: string) => (Array.isArray(source[key]) ? source[key] : []);
  const text = (item: unknown, key: string) => {
    if (typeof item === "string") return item.trim();
    if (item && typeof item === "object") {
      const candidate = (item as Record<string, unknown>)[key];
      return typeof candidate === "string" ? candidate.trim() : "";
    }
    return "";
  };

  return {
    decisions: list("decisions")
      .map((item) => ({ summary: text(item, "summary"), author: text(item, "author") || undefined }))
      .filter((item) => item.summary),
    action_items: list("action_items")
      .map((item) => ({ task: text(item, "task"), assignee: text(item, "assignee") || undefined, due: text(item, "due") || undefined }))
      .filter((item) => item.task),
    blockers: list("blockers")
      .map((item) => ({ description: text(item, "description"), affects: text(item, "affects") || undefined }))
      .filter((item) => item.description),
    budget_mentions: list("budget_mentions")
      .map((item) => ({ detail: text(item, "detail"), amount: text(item, "amount") || undefined }))
      .filter((item) => item.detail),
    hiring_needs: list("hiring_needs")
      .map((item) => ({ role: text(item, "role"), detail: text(item, "detail") || undefined }))
      .filter((item) => item.role),
  };
}

// Exported for use in worker's all-channel scan
export async function extractChannelMessages(messages: MessageInput[], channelName: string, parentName: string): Promise<OpsExtraction | null> {
  const merged: OpsExtraction = {
    decisions: [],
    action_items: [],
    blockers: [],
    budget_mentions: [],
    hiring_needs: [],
  };
  let completedChunks = 0;

  for (let i = 0; i < messages.length; i += CHUNK_SIZE) {
    const chunk = messages.slice(i, i + CHUNK_SIZE);
    const extraction = await callOllama(chunk, parentName || channelName, channelName);
    if (!extraction) continue;

    completedChunks += 1;
    merged.decisions?.push(...(extraction.decisions ?? []));
    merged.action_items?.push(...(extraction.action_items ?? []));
    merged.blockers?.push(...(extraction.blockers ?? []));
    merged.budget_mentions?.push(...(extraction.budget_mentions ?? []));
    merged.hiring_needs?.push(...(extraction.hiring_needs ?? []));
  }

  if (completedChunks === 0) return null;
  return merged;
}

function isEmpty(e: OpsExtraction): boolean {
  return (
    !e.decisions?.length &&
    !e.action_items?.length &&
    !e.blockers?.length &&
    !e.budget_mentions?.length &&
    !e.hiring_needs?.length
  );
}

export async function extractAndStore(
  projectId: string,
  projectName: string,
  channelName: string,
  messages: MessageInput[],
): Promise<void> {
  if (messages.length === 0) return;

  for (let i = 0; i < messages.length; i += CHUNK_SIZE) {
    const chunk = messages.slice(i, i + CHUNK_SIZE);
    const extraction = await callOllama(chunk, projectName, channelName);
    if (!extraction || isEmpty(extraction)) continue;

    const parts: string[] = [];
    if (extraction.decisions?.length) parts.push(`${extraction.decisions.length} decision(s)`);
    if (extraction.action_items?.length) parts.push(`${extraction.action_items.length} action item(s)`);
    if (extraction.blockers?.length) parts.push(`${extraction.blockers.length} blocker(s)`);
    if (extraction.budget_mentions?.length) parts.push(`${extraction.budget_mentions.length} budget mention(s)`);
    if (extraction.hiring_needs?.length) parts.push(`${extraction.hiring_needs.length} hiring need(s)`);

    const timeRange = `${chunk[0].timestamp} – ${chunk[chunk.length - 1].timestamp}`;
    const db = getDb();
    await db.insert(projectActivityLog).values({
      projectId,
      eventType: "ai_ops_extraction",
      summary: `[${channelName}] ${timeRange}: ${parts.join(", ")} from ${chunk.length} messages`,
      actorLabel: "ops-bot",
      metadata: { channel: channelName, messageCount: chunk.length, timeRange, extraction },
    });
    console.log(`[ai-extractor] ${projectName}/${channelName}: ${parts.join(", ")}`);
  }
}

export type ChannelExtractionInput = {
  channelName: string;
  parentName: string | null;
  extraction: OpsExtraction;
  messageCount: number;
};

export async function generateOpsSummary(channels: ChannelExtractionInput[]): Promise<string> {
  const allDecisions = channels.flatMap((c) =>
    (c.extraction.decisions ?? []).map((d) => `[${c.parentName ?? c.channelName}] ${d.summary}`),
  );
  const allBlockers = channels.flatMap((c) =>
    (c.extraction.blockers ?? []).map((b) => `[${c.parentName ?? c.channelName}] ${b.description}${b.affects ? ` (affects: ${b.affects})` : ""}`),
  );
  const allActions = channels.flatMap((c) =>
    (c.extraction.action_items ?? []).map((a) => `[${c.parentName ?? c.channelName}] ${a.task}${a.assignee ? ` → ${a.assignee}` : ""}${a.due ? ` (due: ${a.due})` : ""}`),
  );
  const allBudget = channels.flatMap((c) =>
    (c.extraction.budget_mentions ?? []).map((b) => `[${c.parentName ?? c.channelName}] ${b.detail}${b.amount ? ` (${b.amount})` : ""}`),
  );
  const allHiring = channels.flatMap((c) =>
    (c.extraction.hiring_needs ?? []).map((h) => `[${c.parentName ?? c.channelName}] ${h.role}${h.detail ? ` — ${h.detail}` : ""}`),
  );

  const totalItems = allDecisions.length + allBlockers.length + allActions.length + allBudget.length + allHiring.length;
  if (totalItems === 0) return "No significant ops data found across scanned channels.";

  // If ANTHROPIC_API_KEY is set, use Claude for better quality
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (anthropicKey) {
    const prompt = buildSummaryPrompt(channels.length, allDecisions, allBlockers, allActions, allBudget, allHiring);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": anthropicKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "claude-haiku-4-5-20251001",
          max_tokens: 2048,
          messages: [{ role: "user", content: prompt }],
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) {
        const json = await res.json();
        const text: string = json.content?.[0]?.text ?? "";
        if (text) return text;
      }
    } catch {
      // fall through to Ollama
    }
  }

  // Fallback: use Ollama
  const prompt = buildSummaryPrompt(channels.length, allDecisions, allBlockers, allActions, allBudget, allHiring);
  try {
    const res = await fetch(`${OLLAMA_BASE}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: SUMMARY_MODEL,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3,
      }),
      signal: AbortSignal.timeout(300_000),
    });
    if (!res.ok) throw new Error(`Ollama ${res.status}`);
    const json = await res.json();
    return json.choices?.[0]?.message?.content ?? "Summary generation failed.";
  } catch (e) {
    console.error("[ai-extractor] summary generation failed", e);
    return buildFallbackSummary(channels.length, allDecisions, allBlockers, allActions, allBudget, allHiring);
  }
}

function buildSummaryPrompt(
  channelCount: number,
  decisions: string[],
  blockers: string[],
  actions: string[],
  budget: string[],
  hiring: string[],
): string {
  const section = (label: string, items: string[]) =>
    items.length > 0 ? `## ${label} (${items.length})\n${items.join("\n")}` : "";

  return `You are an ops analyst for ForestlyGames, a game studio. Based on AI-extracted data from ${channelCount} Discord channels, write a comprehensive ops briefing. Write in flowing prose paragraphs, not bullet points. Be specific and actionable. Focus on what leadership needs to know right now.

${[
  section("Decisions Made", decisions),
  section("Active Blockers", blockers),
  section("Action Items", actions),
  section("Budget / Financial", budget),
  section("Hiring Needs", hiring),
].filter(Boolean).join("\n\n")}

Write the briefing now. Skip any category that has no data. Lead with the most critical items.`;
}

function buildFallbackSummary(
  channelCount: number,
  decisions: string[],
  blockers: string[],
  actions: string[],
  budget: string[],
  hiring: string[],
): string {
  const section = (label: string, items: string[], maxItems: number) => {
    if (items.length === 0) return "";
    const visible = items.slice(0, maxItems).map((item) => `- ${item}`);
    const hidden = items.length > maxItems ? `\n- ...and ${items.length - maxItems} more.` : "";
    return `\n\n${label} (${items.length})\n${visible.join("\n")}${hidden}`;
  };

  return [
    `Ops summary from ${channelCount} Discord channels with extracted activity. Local AI completed the extraction pass, but the final prose synthesis timed out, so this is the structured briefing fallback.`,
    section("Active Blockers", blockers, 25),
    section("Action Items", actions, 35),
    section("Hiring Needs", hiring, 25),
    section("Budget / Financial Mentions", budget, 20),
    section("Decisions", decisions, 25),
  ]
    .filter(Boolean)
    .join("")
    .trim();
}
