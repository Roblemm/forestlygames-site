import { getDueSoon } from "@/lib/budget/queries";
import { formatUsd } from "@/lib/format-money";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const webhook = process.env.DISCORD_WEBHOOK_URL;
  if (!webhook) {
    return new Response("DISCORD_WEBHOOK_URL not set", { status: 500 });
  }

  const days = Number(process.env.BUDGET_DIGEST_DAYS ?? "7") || 7;
  const rows = await getDueSoon(days);

  const lines =
    rows.length === 0
      ? [`No obligations due in the next ${days} days.`]
      : rows.map(
          (r) =>
            `• ${r.projectName} / ${r.personLabel} — ${formatUsd(r.amountRemaining)} due ${r.dueDate ?? "?"} (${r.publicCode ?? "?"})`,
        );

  const content = `**Budget digest (${days}d)**\n${lines.join("\n")}`.slice(0, 1900);

  const res = await fetch(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });

  if (!res.ok) {
    return new Response(await res.text(), { status: 502 });
  }

  return new Response("ok", { status: 200 });
}
