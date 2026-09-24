import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  APPLICATION_DECLINE_MESSAGE,
  APPLICATION_REVIEWER_ROLE_IDS,
  applicationCommands,
  addUserToOpenApplicationThreads,
  buildApplicationThreadName,
  hasApplicationReviewerRole,
  extractRoleFromApplicationEmbeds,
  inferDisplayNameFromThreadName,
  inferRoleFromThreadName,
  joinApplicationThreads,
  joinThread,
  planApplicationThreadUpdateFromCurrentName,
  planApplicationThreadUpdate,
  parseReviewFromThreadName,
  removeUserFromApplicationThreads,
  resolveApplicationRole,
  resolveApplicantDisplayName,
  slugApplicantName,
  slugTicketPart,
} from "./application-bot";

const CHECK = "\u2705";
const FOLDER = "\uD83D\uDCC1";
const BLUE = "\uD83D\uDD35";
const DIAMOND = "\uD83D\uDC8E";

describe("application bot ticket formatting", () => {
  it("formats role text as lowercase dash ticket parts", () => {
    assert.equal(slugTicketPart("Jath"), "jath");
    assert.equal(slugTicketPart("Lead Scripter"), "lead-scripter");
    assert.equal(slugTicketPart("  Blue_Jay!! Builder  "), "blue-jay-builder");
  });

  it("compacts applicant display-name spaces instead of adding dashes", () => {
    assert.equal(slugApplicantName("Jath Cool"), "jathcool");
    assert.equal(slugApplicantName("  Blue_Jay!! Builder  "), "bluejaybuilder");
  });

  it("builds approved renamed and declined thread names", () => {
    assert.equal(
      buildApplicationThreadName({ status: "renamed", displayName: "Jath", role: "Scripter" }),
      "🔵-jath-scripter",
    );
    assert.equal(
      buildApplicationThreadName({ status: "accepted", displayName: "Jath", role: "Scripter" }),
      "✅-jath-scripter",
    );
    assert.equal(
      buildApplicationThreadName({ status: "declined", displayName: "Jath", role: "Scripter" }),
      "❌-jath-scripter",
    );
  });

  it("builds tier and rating review thread names", () => {
    assert.equal(
      buildApplicationThreadName({ status: "renamed", displayName: "Jath", role: "Scripter", tier: 1, rating: 9 }),
      "💎-t1-r9-jath-scripter",
    );
    assert.equal(
      buildApplicationThreadName({ status: "renamed", displayName: "Jath", role: "Builder", tier: 2, rating: 7 }),
      "⭐-t2-r7-jath-builder",
    );
    assert.equal(
      buildApplicationThreadName({ status: "renamed", displayName: "Jath", role: "UI", tier: 3, rating: 5 }),
      "🟠-t3-r5-jath-ui",
    );
    assert.equal(
      buildApplicationThreadName({ status: "declined", displayName: "Jath", role: "Scripter", tier: 3, rating: 4 }),
      "❌-t3-r4-jath-scripter",
    );
    assert.equal(
      buildApplicationThreadName({ status: "accepted", displayName: "Jath", role: "Scripter", tier: 1, rating: 9 }),
      "✅-t1-r9-jath-scripter",
    );
    assert.equal(
      buildApplicationThreadName({ status: "renamed", displayName: "Jath", role: "Scripter", rating: 8 }),
      "🔵-r8-jath-scripter",
    );
  });

  it("omits the role when no role was provided or inferred", () => {
    assert.equal(buildApplicationThreadName({ status: "renamed", displayName: "Jath Cool", role: null }), "🔵-jathcool");
  });

  it("infers an existing non-numeric role from the current thread name", () => {
    assert.equal(inferRoleFromThreadName("jath-scripter", "Jath"), "scripter");
    assert.equal(inferRoleFromThreadName("🔵-jath-lead-scripter", "Jath"), "lead-scripter");
    assert.equal(inferRoleFromThreadName("jath-cool-scripter", "Jath Cool"), "scripter");
    assert.equal(inferRoleFromThreadName("💎-t1-r9-jath-scripter", "Jath"), "scripter");
    assert.equal(inferRoleFromThreadName("jath-439", "Jath"), null);
  });

  it("infers the applicant display name from formatted review thread names", () => {
    assert.equal(inferDisplayNameFromThreadName("💎-t1-r9-strangesyt-scripter"), "strangesyt");
    assert.equal(inferDisplayNameFromThreadName("⭐-t2-jathcool-builder"), "jathcool");
    assert.equal(inferDisplayNameFromThreadName("🔵-jath-scripter"), "jath");
    assert.equal(inferDisplayNameFromThreadName("old-thread-name"), null);
    assert.equal(inferDisplayNameFromThreadName("🔵-alex"), "alex");
  });

  it("parses existing tier/rating/role from review thread names", () => {
    assert.deepEqual(parseReviewFromThreadName("💎-t1-r9-jath-scripter", "Jath"), {
      tier: 1,
      rating: 9,
      role: "scripter",
    });
    assert.deepEqual(parseReviewFromThreadName("🔵-r8-jath-scripter", "Jath"), {
      tier: null,
      rating: 8,
      role: "scripter",
    });
    assert.deepEqual(parseReviewFromThreadName("jath-439", "Jath"), {
      tier: null,
      rating: null,
      role: null,
    });
  });

  it("plans decline as a rename/message action without closing the thread", () => {
    const plan = planApplicationThreadUpdate({
      action: "decline",
      currentThreadName: "jath-scripter",
      displayName: "Jath",
      role: null,
    });

    assert.equal(plan.newName, "❌-jath-scripter");
    assert.equal(plan.sendDeclineMessage, true);
    assert.equal(plan.archiveThread, false);
  });

  it("preserves accepted or declined status when renaming applicant and role", () => {
    assert.equal(
      planApplicationThreadUpdate({
        action: "rename",
        currentThreadName: "✅-t1-r9-oldname-scripter",
        displayName: "New Name",
        role: "Builder",
      }).newName,
      "✅-t1-r9-newname-builder",
    );

    assert.equal(
      planApplicationThreadUpdate({
        action: "rename",
        currentThreadName: "❌-r4-oldname-scripter",
        displayName: "New Name",
        role: "UI Artist",
      }).newName,
      "❌-r4-newname-ui-artist",
    );
  });

  it("plans accept as a rename-only action with the check mark prefix", () => {
    const plan = planApplicationThreadUpdateFromCurrentName({
      action: "accept",
      currentThreadName: "🔵-larapauley-ui",
    });

    assert.equal(plan.newName, "✅-larapauley-ui");
    assert.equal(plan.sendDeclineMessage, false);
    assert.equal(plan.archiveThread, false);
  });

  it("plans accept by only replacing the current status prefix", () => {
    const plan = planApplicationThreadUpdateFromCurrentName({
      action: "accept",
      currentThreadName: "💎-t1-r9-jath-scripter",
    });

    assert.equal(plan.newName, "✅-t1-r9-jath-scripter");
    assert.equal(plan.sendDeclineMessage, false);
    assert.equal(plan.archiveThread, false);
  });

  it("plans queue by adding a folder after the current front icon", () => {
    assert.equal(
      planApplicationThreadUpdateFromCurrentName({
        action: "queue",
        currentThreadName: `${BLUE}-jath-scripter`,
      }).newName,
      `${BLUE}-${FOLDER}-jath-scripter`,
    );
    assert.equal(
      planApplicationThreadUpdateFromCurrentName({
        action: "queue",
        currentThreadName: `${DIAMOND}-t1-r9-jath-scripter`,
      }).newName,
      `${DIAMOND}-${FOLDER}-t1-r9-jath-scripter`,
    );
    assert.equal(
      planApplicationThreadUpdateFromCurrentName({
        action: "queue",
        currentThreadName: `${CHECK}-jath-scripter`,
      }).newName,
      `${CHECK}-${FOLDER}-jath-scripter`,
    );
  });

  it("preserves a queued folder behind the accepted checkmark", () => {
    assert.equal(
      planApplicationThreadUpdateFromCurrentName({
        action: "accept",
        currentThreadName: `${BLUE}-${FOLDER}-jath-scripter`,
      }).newName,
      `${CHECK}-${FOLDER}-jath-scripter`,
    );
  });

  it("plans rating, tier, review, and decline directly from the current thread name", () => {
    assert.equal(
      planApplicationThreadUpdateFromCurrentName({
        action: "rate",
        currentThreadName: "🔵-larapauley-ui",
        rating: 8,
      }).newName,
      "🔵-r8-larapauley-ui",
    );
    assert.equal(
      planApplicationThreadUpdateFromCurrentName({
        action: "tier",
        currentThreadName: "🔵-r8-larapauley-ui",
        tier: 1,
      }).newName,
      "💎-t1-r8-larapauley-ui",
    );
    assert.equal(
      planApplicationThreadUpdateFromCurrentName({
        action: "review",
        currentThreadName: "🔵-larapauley-ui",
        tier: 2,
        rating: 7,
      }).newName,
      "⭐-t2-r7-larapauley-ui",
    );
    assert.deepEqual(
      planApplicationThreadUpdateFromCurrentName({
        action: "decline",
        currentThreadName: "⭐-t2-r7-larapauley-ui",
      }),
      {
        newName: "❌-t2-r7-larapauley-ui",
        sendDeclineMessage: true,
        archiveThread: false,
      },
    );
  });

  it("uses the fixed decline message", () => {
    assert.match(APPLICATION_DECLINE_MESSAGE, /^Hello,/);
    assert.match(APPLICATION_DECLINE_MESSAGE, /apply to join our team/);
    assert.doesNotMatch(APPLICATION_DECLINE_MESSAGE, /development team/);
    assert.match(APPLICATION_DECLINE_MESSAGE, /ForestlyGames Hiring Team$/);
  });
});

describe("application bot command definitions", () => {
  it("registers short top-level application commands", () => {
    const commandNames = new Set(applicationCommands.map((entry) => entry.name));
    assert.deepEqual(
      commandNames,
      new Set([
        "rename",
        "rn",
        "accept",
        "decline",
        "queue",
        "rate",
        "tier",
        "review",
        "panel",
        "join_threads",
        "add_to_open_threads",
        "remove_from_threads",
      ]),
    );
    assert.ok(applicationCommands.every((entry) => entry.type === 1));
    assert.ok(applicationCommands.every((entry) => entry.default_member_permissions == null));
  });

  it("keeps role optional for rename and decline", () => {
    const rename = applicationCommands.find((entry) => entry.name === "rename");
    const rn = applicationCommands.find((entry) => entry.name === "rn");
    const decline = applicationCommands.find((entry) => entry.name === "decline");

    assert.equal(rename?.options?.find((option) => option.name === "role")?.required, false);
    assert.equal(rn?.options?.find((option) => option.name === "role")?.required, false);
    assert.equal(decline?.options?.find((option) => option.name === "role")?.required, false);
  });

  it("registers rating, tier, review, and panel commands", () => {
    const rate = applicationCommands.find((entry) => entry.name === "rate");
    const tier = applicationCommands.find((entry) => entry.name === "tier");
    const review = applicationCommands.find((entry) => entry.name === "review");
    const panel = applicationCommands.find((entry) => entry.name === "panel");

    assert.equal(rate?.options?.find((option) => option.name === "score")?.required, true);
    assert.equal(tier?.options?.find((option) => option.name === "tier")?.required, true);
    assert.equal(review?.options?.find((option) => option.name === "score")?.required, true);
    assert.equal(review?.options?.find((option) => option.name === "tier")?.required, true);
    assert.ok(panel);
  });

  it("registers a required user option for adding someone to open threads", () => {
    const addToOpenThreads = applicationCommands.find((entry) => entry.name === "add_to_open_threads");
    const user = addToOpenThreads?.options?.find((option) => option.name === "user");

    assert.equal(user?.type, 6);
    assert.equal(user?.required, true);
  });

  it("registers remove-from-threads with a required user and optional archived toggle", () => {
    const removeFromThreads = applicationCommands.find((entry) => entry.name === "remove_from_threads");
    const user = removeFromThreads?.options?.find((option) => option.name === "user");
    const includeArchived = removeFromThreads?.options?.find((option) => option.name === "include_archived");

    assert.equal(user?.type, 6);
    assert.equal(user?.required, true);
    assert.equal(includeArchived?.type, 5);
    assert.equal(includeArchived?.required, false);
  });

  it("allows the configured reviewer roles", () => {
    assert.equal(APPLICATION_REVIEWER_ROLE_IDS.has("1520203769315463361"), true);
    assert.equal(hasApplicationReviewerRole(["1510283500765446294"]), true);
    assert.equal(hasApplicationReviewerRole(["unknown-role"]), false);
  });
});

describe("application applicant detection", () => {
  it("extracts the application role from Gilbert's embedded role field", () => {
    const role = extractRoleFromApplicationEmbeds([
      {
        id: "message-1",
        author: { id: "1325579039888511056", username: "Tickets v2", bot: true },
        embeds: [
          {
            fields: [
              { name: "Portfolio or Examples of Work", value: "https://example.com" },
              { name: "What type of role are you interested in?", value: "Scripter" },
            ],
          },
        ],
      },
    ]);

    assert.equal(role, "Scripter");
  });

  it("ignores role-looking embed fields from non-Gilbert messages", () => {
    const role = extractRoleFromApplicationEmbeds([
      {
        id: "message-1",
        author: { id: "not-gilbert", username: "Someone", bot: false },
        embeds: [{ fields: [{ name: "What type of role are you interested in?", value: "Builder" }] }],
      },
    ]);

    assert.equal(role, null);
  });

  it("resolves an omitted role from Gilbert's initial embed before falling back to the thread name", async () => {
    const fetcher = async (url: string | URL | Request): Promise<Response> => {
      const fullUrl = String(url);

      if (fullUrl.endsWith("/channels/thread-1/messages?limit=25&after=thread-1")) {
        return Response.json([
          {
            id: "message-1",
            author: { id: "1325579039888511056", username: "Tickets v2", bot: true },
            embeds: [{ fields: [{ name: "What type of role are you interested in?", value: "Scripter" }] }],
          },
        ]);
      }

      if (fullUrl.endsWith("/channels/thread-1/messages?limit=25")) {
        return Response.json([]);
      }

      return Response.json({ message: "unexpected test url" }, { status: 500 });
    };

    const role = await resolveApplicationRole({
      channelId: "thread-1",
      currentThreadName: "strangesyt",
      displayName: "STRANGES_YT",
      token: "test-token",
      fetcher,
    });

    assert.equal(role, "Scripter");
  });

  it("uses the current thread role without fetching messages again", async () => {
    let fetchCalls = 0;
    const role = await resolveApplicationRole({
      channelId: "thread-1",
      currentThreadName: "💎-t1-r9-strangesyt-scripter",
      displayName: "STRANGES_YT",
      token: "test-token",
      fetcher: async () => {
        fetchCalls += 1;
        throw new Error("message fetch should not run when the thread already has a role");
      },
    });

    assert.equal(role, "scripter");
    assert.equal(fetchCalls, 0);
  });

  it("prefers the user mentioned in the initial ticket system message when they have an applicant role", async () => {
    const fetcher = async (url: string | URL | Request): Promise<Response> => {
      const fullUrl = String(url);

      if (fullUrl.endsWith("/channels/thread-1")) {
        return Response.json({ id: "thread-1", type: 12, name: "old-thread-name", owner_id: "ticket-bot" });
      }

      if (fullUrl.endsWith("/channels/thread-1/messages?limit=25&after=thread-1")) {
        return Response.json([
          {
            id: "message-1",
            type: 1,
            author: { id: "ticket-bot", username: "Tickets v2", bot: true },
            mentions: [{ id: "applicant-1", username: "menio", global_name: "Menio Builder", bot: false }],
          },
        ]);
      }

      if (fullUrl.endsWith("/channels/thread-1/messages?limit=25")) {
        return Response.json([]);
      }

      if (fullUrl.endsWith("/guilds/guild-1/members/applicant-1")) {
        return Response.json({
          nick: "Menio Builder",
          user: { id: "applicant-1", username: "menio", global_name: "Menio Builder" },
          roles: ["1456524665370710159"],
        });
      }

      return Response.json({ message: "unexpected test url" }, { status: 500 });
    };

    const displayName = await resolveApplicantDisplayName({
      guildId: "guild-1",
      channelId: "thread-1",
      token: "test-token",
      fetcher,
    });

    assert.equal(displayName, "Menio Builder");
  });
});

describe("application thread joining", () => {
  it("retries Discord rate limits when joining a thread", async () => {
    let calls = 0;
    const fetcher = async (): Promise<Response> => {
      calls += 1;
      if (calls === 1) {
        return Response.json({ message: "You are being rate limited.", retry_after: 0 }, { status: 429 });
      }

      return new Response(null, { status: 204 });
    };

    const joined = await joinThread("thread-1", { token: "test-token", fetcher });

    assert.equal(joined, true);
    assert.equal(calls, 2);
  });

  it("uses guild active threads, filters them to the application channel, and paginates archived private threads", async () => {
    const calls: Array<{ method: string; url: string }> = [];
    const fetcher = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const fullUrl = String(url);
      calls.push({ method: init?.method ?? "GET", url: fullUrl });

      if (fullUrl.endsWith("/guilds/guild-1/threads/active")) {
        return Response.json({
          threads: [
            { id: "active-1", parent_id: "applications-channel", type: 12, thread_metadata: { archived: false } },
            { id: "active-other", parent_id: "other-channel", type: 12, thread_metadata: { archived: false } },
          ],
        });
      }

      if (fullUrl.endsWith("/channels/applications-channel/threads/archived/public?limit=100")) {
        return Response.json({ threads: [], has_more: false });
      }

      if (fullUrl.endsWith("/channels/applications-channel/threads/archived/private?limit=100")) {
        return Response.json({
          threads: [
            {
              id: "archived-1",
              parent_id: "applications-channel",
              type: 12,
              thread_metadata: { archived: true, archive_timestamp: "2026-06-27T10:00:00.000000+00:00" },
            },
          ],
          has_more: true,
        });
      }

      if (fullUrl.includes("/channels/applications-channel/threads/archived/private?limit=100&before=")) {
        return Response.json({
          threads: [
            {
              id: "archived-2",
              parent_id: "applications-channel",
              type: 12,
              thread_metadata: { archived: true, archive_timestamp: "2026-06-26T10:00:00.000000+00:00" },
            },
          ],
          has_more: false,
        });
      }

      if (fullUrl.includes("/thread-members/@me")) {
        return new Response(null, { status: 204 });
      }

      return Response.json({ message: "unexpected test url" }, { status: 500 });
    };

    const result = await joinApplicationThreads("applications-channel", {
      token: "test-token",
      guildId: "guild-1",
      fetcher,
    });

    assert.equal(result.scanned, 3);
    assert.equal(result.joined, 3);
    assert.equal(result.failed, 0);
    assert.ok(calls.some((call) => call.url.endsWith("/guilds/guild-1/threads/active")));
    assert.ok(!calls.some((call) => call.url.endsWith("/channels/applications-channel/threads/active")));
    assert.ok(calls.some((call) => call.url.includes("before=")));
    assert.ok(calls.some((call) => call.url.endsWith("/channels/active-1/thread-members/@me")));
    assert.ok(!calls.some((call) => call.url.endsWith("/channels/active-other/thread-members/@me")));
  });

  it("adds a selected user to active application threads only", async () => {
    const calls: Array<{ method: string; url: string }> = [];
    const fetcher = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const fullUrl = String(url);
      calls.push({ method: init?.method ?? "GET", url: fullUrl });

      if (fullUrl.endsWith("/guilds/guild-1/threads/active")) {
        return Response.json({
          threads: [
            { id: "active-1", parent_id: "applications-channel", type: 12, thread_metadata: { archived: false } },
            { id: "active-2", parent_id: "applications-channel", type: 12, thread_metadata: { archived: false } },
            { id: "active-other", parent_id: "other-channel", type: 12, thread_metadata: { archived: false } },
          ],
        });
      }

      if (fullUrl.endsWith("/channels/active-1/thread-members/user-1")) {
        return new Response(null, { status: 204 });
      }

      if (fullUrl.endsWith("/channels/active-2/thread-members/user-1")) {
        return new Response(null, { status: 204 });
      }

      return Response.json({ message: "unexpected test url" }, { status: 500 });
    };

    const result = await addUserToOpenApplicationThreads("applications-channel", "user-1", {
      token: "test-token",
      guildId: "guild-1",
      fetcher,
    });

    assert.deepEqual(result, { scanned: 2, added: 2, failed: 0 });
    assert.ok(calls.some((call) => call.url.endsWith("/guilds/guild-1/threads/active")));
    assert.ok(calls.some((call) => call.url.endsWith("/channels/active-1/thread-members/user-1")));
    assert.ok(calls.some((call) => call.url.endsWith("/channels/active-2/thread-members/user-1")));
    assert.ok(!calls.some((call) => call.url.endsWith("/channels/active-other/thread-members/user-1")));
    assert.ok(!calls.some((call) => call.url.includes("/archived/")));
  });

  it("removes a selected user from active and archived application threads by default", async () => {
    const calls: Array<{ method: string; url: string }> = [];
    const fetcher = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const fullUrl = String(url);
      calls.push({ method: init?.method ?? "GET", url: fullUrl });

      if (fullUrl.endsWith("/guilds/guild-1/threads/active")) {
        return Response.json({
          threads: [
            { id: "active-1", parent_id: "applications-channel", type: 12, thread_metadata: { archived: false } },
            { id: "active-other", parent_id: "other-channel", type: 12, thread_metadata: { archived: false } },
          ],
        });
      }

      if (fullUrl.endsWith("/channels/applications-channel/threads/archived/public?limit=100")) {
        return Response.json({
          threads: [
            {
              id: "archived-public-1",
              parent_id: "applications-channel",
              type: 12,
              thread_metadata: { archived: true, archive_timestamp: "2026-06-27T10:00:00.000000+00:00" },
            },
          ],
          has_more: false,
        });
      }

      if (fullUrl.endsWith("/channels/applications-channel/threads/archived/private?limit=100")) {
        return Response.json({
          threads: [
            {
              id: "archived-private-1",
              parent_id: "applications-channel",
              type: 12,
              thread_metadata: { archived: true, archive_timestamp: "2026-06-26T10:00:00.000000+00:00" },
            },
          ],
          has_more: false,
        });
      }

      if (
        fullUrl.endsWith("/channels/active-1/thread-members/user-1") ||
        fullUrl.endsWith("/channels/archived-public-1/thread-members/user-1") ||
        fullUrl.endsWith("/channels/archived-private-1/thread-members/user-1")
      ) {
        assert.equal(init?.method, "DELETE");
        return new Response(null, { status: 204 });
      }

      return Response.json({ message: "unexpected test url" }, { status: 500 });
    };

    const result = await removeUserFromApplicationThreads("applications-channel", "user-1", {
      token: "test-token",
      guildId: "guild-1",
      fetcher,
    });

    assert.deepEqual(result, { scanned: 3, removed: 3, failed: 0 });
    assert.ok(calls.some((call) => call.url.endsWith("/guilds/guild-1/threads/active")));
    assert.ok(calls.some((call) => call.url.includes("/threads/archived/public")));
    assert.ok(calls.some((call) => call.url.includes("/threads/archived/private")));
    assert.ok(calls.some((call) => call.method === "DELETE" && call.url.endsWith("/channels/active-1/thread-members/user-1")));
    assert.ok(calls.some((call) => call.method === "DELETE" && call.url.endsWith("/channels/archived-public-1/thread-members/user-1")));
    assert.ok(calls.some((call) => call.method === "DELETE" && call.url.endsWith("/channels/archived-private-1/thread-members/user-1")));
    assert.ok(!calls.some((call) => call.url.endsWith("/channels/active-other/thread-members/user-1")));
  });
});
