/**
 * Guild commands are registered explicitly instead of during deploy so command
 * changes stay under operator control.
 */
export const guildCommands = [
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
    name: "commitments",
    description: "List commitments and their status in a Discord-friendly view",
    type: 1,
    default_member_permissions: "0",
    options: [
      {
        name: "status",
        description: "Filter by commitment status",
        type: 3,
        required: false,
        choices: [
          { name: "Approved", value: "APPROVED" },
          { name: "Planned", value: "PLANNED" },
          { name: "Paid", value: "PAID" },
          { name: "Cancelled", value: "CANCELLED" },
          { name: "Needs review", value: "NEEDS_REVIEW" },
        ],
      },
      { name: "search", description: "Search by project or person", type: 3, required: false },
    ],
  },
  {
    name: "commitment",
    description: "Open a commitment panel from a searchable picker",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "search", description: "Search by project or person", type: 3, required: false },
    ],
  },
  {
    name: "status",
    description: "Quickly change a commitment status or review flag",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "search", description: "Search by project or person", type: 3, required: false },
      {
        name: "set",
        description: "Status or review state to apply",
        type: 3,
        required: false,
        choices: [
          { name: "Approved", value: "APPROVED" },
          { name: "Planned", value: "PLANNED" },
          { name: "Cancelled", value: "CANCELLED" },
          { name: "Needs review", value: "NEEDS_REVIEW" },
          { name: "Review done", value: "REVIEW_DONE" },
        ],
      },
    ],
  },
  {
    name: "pending",
    description: "List pending payments or mark a commitment payment as pending",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "search", description: "Search by project or person to mark pending", type: 3, required: false },
      { name: "amount", description: "Amount USD, defaults to remaining balance", type: 3, required: false },
      { name: "method", description: "Payment method/account", type: 3, required: false },
    ],
  },
  {
    name: "paid",
    description: "Record a commitment payment quickly",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "search", description: "Search by project or person to mark paid", type: 3, required: false },
      { name: "amount", description: "Amount USD, defaults to remaining balance", type: 3, required: false },
      { name: "method", description: "Payment method/account", type: 3, required: false },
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
      { name: "budget", description: "Project budget USD", type: 3, required: false },
    ],
  },
  {
    name: "view",
    description: "Open a project budget panel with commitment add and edit actions",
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
    description: "Summarize liquid resources and payment accounts",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "reviews",
    description: "List commitments with agreements needing review",
    type: 1,
    default_member_permissions: "0",
  },
  {
    name: "onboard",
    description: "Start onboarding a new hire for a project you manage",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "person", description: "The hire to onboard", type: 6, required: true },
      { name: "project_id", description: "Project UUID from the admin database", type: 3, required: true },
      { name: "role", description: "Role they're filling", type: 3, required: false },
    ],
  },
  {
    name: "begin-agreement",
    description: "Run inside a freshly created agreement thread to start terms for a hire",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "person", description: "The hire this agreement is for", type: 6, required: true },
    ],
  },
  {
    name: "add-here",
    description: "Add a member to the project thread this command is run in",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "person", description: "The member to add to this thread", type: 6, required: true },
    ],
  },
  {
    name: "remove-here",
    description: "Remove a member from the project thread this command is run in",
    type: 1,
    default_member_permissions: "0",
    options: [
      { name: "person", description: "The member to remove from this thread", type: 6, required: true },
    ],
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
        description: "Show ops bot routing and worker settings",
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
        description: "Ops extraction summary — decisions, blockers, action items across projects",
        type: 1,
        options: [
          { name: "project", description: "Filter by project name (partial match)", type: 3, required: false },
          { name: "days", description: "Look back N days (default 7)", type: 4, required: false, min_value: 1, max_value: 30 },
        ],
      },
      {
        name: "extract",
        description: "Show last AI extraction sync state per linked channel",
        type: 1,
      },
      {
        name: "threads",
        description: "Show last known thread join count from the worker startup",
        type: 1,
      },
      {
        name: "autosync",
        description: "AI-match unlinked projects to Discord channels by name — confirm each one",
        type: 1,
      },
    ],
  },
];

export async function registerDiscordCommands(): Promise<void> {
  const appId = process.env.DISCORD_APPLICATION_ID;
  const guildId = process.env.DISCORD_GUILD_ID;
  const token = process.env.DISCORD_BOT_TOKEN;

  if (!appId || !guildId || !token) {
    throw new Error("Missing DISCORD_APPLICATION_ID, DISCORD_GUILD_ID, or DISCORD_BOT_TOKEN");
  }

  const url = `https://discord.com/api/v10/applications/${appId}/guilds/${guildId}/commands`;

  const res = await fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bot ${token}`,
    },
    body: JSON.stringify(guildCommands),
  });

  if (!res.ok) {
    throw new Error(await res.text());
  }

  console.log("Registered", guildCommands.length, "guild commands.");
}
