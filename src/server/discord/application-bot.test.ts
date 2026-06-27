import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  APPLICATION_DECLINE_MESSAGE,
  applicationCommands,
  buildApplicationThreadName,
  slugTicketPart,
} from "./application-bot";

describe("application bot ticket formatting", () => {
  it("formats display names and roles as lowercase dash ticket parts", () => {
    assert.equal(slugTicketPart("Jath"), "jath");
    assert.equal(slugTicketPart("Lead Scripter"), "lead-scripter");
    assert.equal(slugTicketPart("  Blue_Jay!! Builder  "), "blue-jay-builder");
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

  it("uses the fixed decline message", () => {
    assert.match(APPLICATION_DECLINE_MESSAGE, /^Hello,/);
    assert.match(APPLICATION_DECLINE_MESSAGE, /ForestlyGames' Hiring Team$/);
  });
});

describe("application bot command definitions", () => {
  it("registers one top-level /application command with required subcommands", () => {
    const command = applicationCommands.find((entry) => entry.name === "application");

    assert.ok(command);
    assert.equal(command.type, 1);
    assert.equal(command.default_member_permissions, "0");

    const subcommandNames = new Set(command.options?.map((option) => option.name));
    assert.deepEqual(subcommandNames, new Set(["rename", "decline", "join_threads"]));
  });

  it("requires a manual role for rename and decline", () => {
    const command = applicationCommands.find((entry) => entry.name === "application");
    const rename = command?.options?.find((option) => option.name === "rename");
    const decline = command?.options?.find((option) => option.name === "decline");

    assert.equal(rename?.options?.find((option) => option.name === "role")?.required, true);
    assert.equal(decline?.options?.find((option) => option.name === "role")?.required, true);
  });
});
