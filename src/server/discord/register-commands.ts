import {trubooServer,trubooBotToken} from "../../lib/truboo-servers";
/**
 * Guild commands are registered explicitly instead of during deploy so command
 * changes stay under operator control.
 */
export const guildCommands = [
  {
    name: "pay",
    description: "Guided flow: pick a studio, project, commitment, and payment method, then record the payout",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "hire",
    description: "Guided flow: pick a studio, project, and currency, then create a new commitment",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "commitments",
    description: "List commitments and their current status in a Discord-friendly view",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "commitment",
    description: "Open a commitment panel from a searchable picker",
    type: 1,
    default_member_permissions: "0",
    options: [{ name: "search", description: "Search by project or person", type: 3, required: false }],
  },
  {
    name: "pending",
    description: "List pending payments or mark a commitment payment as pending",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "search", description: "Search by project or person to mark pending", type: 3, required: false },
      { name: "amount", description: "Amount in the commitment's currency (USD or Robux); defaults to remaining balance", type: 3, required: false },
      { name: "method", description: "Payment method or account", type: 3, required: false },
    ],
  },
  {
    name: "paid",
    description: "Record a commitment payment quickly",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "search", description: "Search by project or person to mark paid", type: 3, required: false },
      { name: "amount", description: "Amount in the commitment's currency (USD or Robux); defaults to remaining balance", type: 3, required: false },
      { name: "method", description: "Payment method or account", type: 3, required: false },
      { name: "reference", description: "Payment reference", type: 3, required: false },
    ],
  },
  {
    name: "project",
    description: "Create a new project quickly",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "name", description: "Project name", type: 3, required: true },
      { name: "studio", description: "Studio slug, defaults to gmg", type: 3, required: false },
      { name: "budget", description: "Project budget in USD", type: 3, required: false },
    ],
  },
  {
    name: "projects",
    description: "Open a project panel with commitment add and edit actions",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "view",
    description: "Open the project picker and browse budget views",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "budget",
    description: "Browse project budgets in the same order as the admin Games page",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "resources",
    description: "Summarize available funds and payment accounts",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "reviews",
    description: "List commitments with agreements that still need review",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "onboard",
    description: "Start onboarding a new hire with a guided project picker",
    type: 1,
    options: [{ name: "person", description: "The hire to onboard", type: 6, required: true }],
  },
  {
    name: "begin-agreement",
    description: "Run inside the onboarding agreement thread to start agreement terms for a hire",
    type: 1,
    options: [{ name: "person", description: "The hire this agreement is for", type: 6, required: true }],
  },
  {
    name: "initiate",
    description: "Start a 3-step payment initiation flow for a hire commitment",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "search", description: "Search by project or person to pick the commitment", type: 3, required: false },
    ],
  },
  {
    name: "add-here",
    description: "Add a member to the current project thread",
    type: 1,
    options: [{ name: "person", description: "The member to add to this thread", type: 6, required: true }],
  },
  {
    name: "remove-here",
    description: "Remove a member from the current project thread",
    type: 1,
    options: [{ name: "person", description: "The member to remove from this thread", type: 6, required: true }],
  },
  {
    name: "ops",
    description: "Local-first Discord studio operations tools",
    type: 1,
    default_member_permissions: "0",
    options: [
      {
        name: "link_project",
        description: "Link a database project to Discord channels or access roles",
        type: 1,
        options: [
          { name: "project_id", description: "Project UUID from the admin database", type: 3, required: true },
          { name: "channel_id", description: "Project channel id or #mention", type: 3, required: false },
          { name: "category_id", description: "Category id or #mention", type: 3, required: false },
          { name: "access_role_id", description: "Project access role id or @role mention", type: 3, required: false },
        ],
      },
      {
        name: "resync",
        description: "Log a request for the local worker to resync on startup",
        type: 1,
        options: [
          {
            name: "scope",
            description: "What to resync",
            type: 3,
            required: false,
            choices: [
              { name: "All", value: "all" },
              { name: "Projects", value: "projects" },
              { name: "Members", value: "members" },
            ],
          },
        ],
      },
      {
        name: "settings",
        description: "Show bot routing and worker settings",
        type: 1,
      },
      {
        name: "decisions",
        description: "Show AI-extracted decisions from ops channels",
        type: 1,
        options: [
          { name: "project", description: "Filter by project name (partial match)", type: 3, required: false },
          { name: "days", description: "Look back N days (default 7)", type: 4, required: false, min_value: 1, max_value: 30 },
        ],
      },
      {
        name: "blockers",
        description: "Show AI-extracted blockers from ops channels",
        type: 1,
        options: [
          { name: "project", description: "Filter by project name (partial match)", type: 3, required: false },
          { name: "days", description: "Look back N days (default 14)", type: 4, required: false, min_value: 1, max_value: 30 },
        ],
      },
      {
        name: "summary",
        description: "Ops extraction summary - decisions, blockers, and action items across projects",
        type: 1,
        options: [
          { name: "project", description: "Filter by project name (partial match)", type: 3, required: false },
          { name: "days", description: "Look back N days (default 7)", type: 4, required: false, min_value: 1, max_value: 30 },
        ],
      },
      {
        name: "extract",
        description: "Show the latest AI extraction sync state per linked channel",
        type: 1,
      },
      {
        name: "threads",
        description: "Show the last known thread join count from worker startup",
        type: 1,
      },
      {
        name: "autosync",
        description: "AI-match unlinked projects to Discord channels by name and confirm each one",
        type: 1,
      },
    ],
  },
];

export async function registerDiscordCommands(targetGuildId?:string): Promise<void> {
  const appId = process.env.DISCORD_APPLICATION_ID;
  const guildId = targetGuildId ?? process.env.DISCORD_GUILD_ID;
  const token = trubooBotToken(process.env);

  if (!appId || !guildId || !token) {
    throw new Error("Missing DISCORD_APPLICATION_ID, DISCORD_GUILD_ID, or DISCORD_BOT_TOKEN");
  }

  const profile=trubooServer(process.env,guildId);
  if(!profile)throw new Error("Configure the target Truboo server profile before registering commands.");
  const commands=profile.commandSet==="teams"?guildCommands:[];
  const url = `https://discord.com/api/v10/applications/${appId}/guilds/${guildId}/commands`;

  const res = await fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bot ${token}`,
    },
    body: JSON.stringify(commands),
  });

  if (!res.ok) {
    throw new Error(await res.text());
  }

  console.log("Registered", commands.length, "Truboo commands for", profile.name, guildId);
}
