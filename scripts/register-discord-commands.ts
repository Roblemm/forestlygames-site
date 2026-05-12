/**
 * Register slash commands with a guild (faster than global).
 * Usage: `npm run discord:register`
 * Requires: DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID, DISCORD_GUILD_ID
 */
import { loadEnvForCli } from "./load-env-for-cli";

loadEnvForCli();

const appId = process.env.DISCORD_APPLICATION_ID;
const guildId = process.env.DISCORD_GUILD_ID;
const token = process.env.DISCORD_BOT_TOKEN;

if (!appId || !guildId || !token) {
  console.error("Missing DISCORD_APPLICATION_ID, DISCORD_GUILD_ID, or DISCORD_BOT_TOKEN");
  process.exit(1);
}

const commands = [
  {
    name: "pay",
    description: "Guided wizard: pick studio → project → commitment → method, then record a payment",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "hire",
    description: "Guided wizard: pick studio → project → currency, then create a USD or Robux commitment",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "fg_admin",
    description: "Open the ForestlyGames budget admin panel",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "fg_studio",
    description: "Studio budget summary; pass a slug for that studio's detail",
    type: 1,
    default_member_permissions: "0",
    options: [
      {
        name: "slug",
        description: "Studio slug (e.g. gmg or forestlygames)",
        type: 3,
        required: false,
      },
    ],
  },
  {
    name: "fg_budget_gmg",
    description: "PartnerStudio cap, paid so far, and three “left” metrics",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "fg_budget_due",
    description: "List obligations due in the next N days",
    type: 1,
    default_member_permissions: "0",
    options: [
      {
        name: "days",
        description: "Days ahead (default 7)",
        type: 4,
        required: false,
        min_value: 1,
        max_value: 60,
      },
    ],
  },
  {
    name: "fg_budget_pressure",
    description: "Show projects closest to or over their budget",
    type: 1,
    default_member_permissions: "0",
    options: [
      {
        name: "limit",
        description: "Number of projects to show (default 8)",
        type: 4,
        required: false,
        min_value: 1,
        max_value: 15,
      },
    ],
  },
  {
    name: "fg_agreements_review",
    description: "List commitments with agreements needing review",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "fg_resources",
    description: "Summarize liquid resources and payment accounts",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "fg_commitment_add",
    description: "Add a commitment to a project (UUID project_id)",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "project_id", description: "Project UUID", type: 3, required: true },
      { name: "person", description: "Person / slot label", type: 3, required: true },
      { name: "amount", description: "Amount USD", type: 3, required: true },
      { name: "due_date", description: "YYYY-MM-DD (optional)", type: 3, required: false },
    ],
  },
  {
    name: "fg_payment_add",
    description: "Record a payment on a commitment code (e.g. C001)",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "code", description: "Commitment code", type: 3, required: true },
      { name: "amount", description: "Payment amount USD", type: 3, required: true },
    ],
  },
];

const url = `https://discord.com/api/v10/applications/${appId}/guilds/${guildId}/commands`;

async function main() {
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bot ${token}`,
    },
    body: JSON.stringify(commands),
  });

  if (!res.ok) {
    console.error(await res.text());
    process.exit(1);
  }

  console.log("Registered", commands.length, "guild commands.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
