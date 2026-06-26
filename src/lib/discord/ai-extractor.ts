import { getDb } from "@/db";
import { projectActivityLog } from "@/db/schema";

const OLLAMA_BASE = process.env.OLLAMA_URL ?? "http://localhost:11434/v1";
const MODEL = process.env.OLLAMA_MODEL ?? "qwen2.5:7b";
const CHUNK_SIZE = 40;

export type MessageInput = {
  author: string;
  content: string;
  timestamp: string;
};

type OpsExtraction = {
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

  const res = await fetch(`${OLLAMA_BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.1,
      response_format: { type: "json_object" },
    }),
    signal: AbortSignal.timeout(90_000),
  });

  if (!res.ok) {
    console.error("[ai-extractor] ollama error", res.status, await res.text().catch(() => ""));
    return null;
  }

  const json = await res.json();
  const raw: string = json.choices?.[0]?.message?.content ?? "{}";
  try {
    return JSON.parse(raw) as OpsExtraction;
  } catch {
    console.error("[ai-extractor] bad json from ollama", raw.slice(0, 200));
    return null;
  }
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

  // Process in chunks so we don't overflow context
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
