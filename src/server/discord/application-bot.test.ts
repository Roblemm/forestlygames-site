import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  APPLICATION_DECLINE_MESSAGE,
  applicationCommands,
  buildApplicationThreadName,
  inferRoleFromThreadName,
  joinApplicationThreads,
  joinThread,
  resolveApplicantDisplayName,
  slugApplicantName,
  slugTicketPart,
} from "./application-bot";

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
      buildApplicationThreadName({ status: "declined", displayName: "Jath", role: "Scripter" }),
      "❌-jath-scripter",
    );
  });

  it("omits the role when no role was provided or inferred", () => {
    assert.equal(buildApplicationThreadName({ status: "renamed", displayName: "Jath Cool", role: null }), "🔵-jathcool");
  });

  it("infers an existing non-numeric role from the current thread name", () => {
    assert.equal(inferRoleFromThreadName("jath-scripter", "Jath"), "scripter");
    assert.equal(inferRoleFromThreadName("🔵-jath-lead-scripter", "Jath"), "lead-scripter");
    assert.equal(inferRoleFromThreadName("jath-cool-scripter", "Jath Cool"), "scripter");
    assert.equal(inferRoleFromThreadName("jath-439", "Jath"), null);
  });

  it("uses the fixed decline message", () => {
    assert.match(APPLICATION_DECLINE_MESSAGE, /^Hello,/);
    assert.match(APPLICATION_DECLINE_MESSAGE, /ForestlyGames' Hiring Team$/);
  });
});

describe("application bot command definitions", () => {
  it("registers short top-level application commands", () => {
    const commandNames = new Set(applicationCommands.map((entry) => entry.name));
    assert.deepEqual(commandNames, new Set(["rename", "decline", "join_threads"]));
    assert.ok(applicationCommands.every((entry) => entry.type === 1));
    assert.ok(applicationCommands.every((entry) => entry.default_member_permissions === "0"));
  });

  it("keeps role optional for rename and decline", () => {
    const rename = applicationCommands.find((entry) => entry.name === "rename");
    const decline = applicationCommands.find((entry) => entry.name === "decline");

    assert.equal(rename?.options?.find((option) => option.name === "role")?.required, false);
    assert.equal(decline?.options?.find((option) => option.name === "role")?.required, false);
  });
});

describe("application applicant detection", () => {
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
});
