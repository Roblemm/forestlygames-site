import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  composeDiscordCommitmentLabel,
  describeDiscordCommitmentIdentity,
  isAgreementReviewablePersonLabel,
} from "./commitment-person-slot";

describe("isAgreementReviewablePersonLabel", () => {
  it("keeps named person commitments in the agreement review queue", () => {
    assert.equal(isAgreementReviewablePersonLabel("Umar - Management"), true);
    assert.equal(isAgreementReviewablePersonLabel("Umar - Management"), true);
  });

  it("filters open slots and budget lines out of the agreement review queue", () => {
    assert.equal(isAgreementReviewablePersonLabel("OPEN - Scripter"), false);
    assert.equal(isAgreementReviewablePersonLabel("??? - UI Designer"), false);
    assert.equal(isAgreementReviewablePersonLabel("Ads"), false);
  });
});

describe("describeDiscordCommitmentIdentity", () => {
  it("separates person hires into person and position", () => {
    assert.deepEqual(
      describeDiscordCommitmentIdentity("Jordan - Scripter"),
      {
        type: "person_hire",
        typeLabel: "Person hire",
        primaryLabel: "Jordan",
        person: "Jordan",
        position: "Scripter",
        budgetItemName: null,
        isOpenRole: false,
      },
    );
  });

  it("treats pure labels like ads as budget items", () => {
    assert.deepEqual(
      describeDiscordCommitmentIdentity("Ads"),
      {
        type: "budget_item",
        typeLabel: "Budget item",
        primaryLabel: "Ads",
        person: null,
        position: null,
        budgetItemName: "Ads",
        isOpenRole: false,
      },
    );
  });

  it("treats open placeholders as open roles", () => {
    assert.deepEqual(
      describeDiscordCommitmentIdentity("OPEN - Builder"),
      {
        type: "open_role",
        typeLabel: "Open role",
        primaryLabel: "Builder",
        person: null,
        position: "Builder",
        budgetItemName: null,
        isOpenRole: true,
      },
    );
  });
});

describe("composeDiscordCommitmentLabel", () => {
  it("builds person-hire labels from separate person and position fields", () => {
    assert.equal(
      composeDiscordCommitmentLabel({ type: "person_hire", person: "Jordan", position: "Scripter" }),
      "Jordan - Scripter",
    );
  });

  it("builds budget-item labels without a fake person value", () => {
    assert.equal(
      composeDiscordCommitmentLabel({ type: "budget_item", budgetItemName: "Ads" }),
      "Ads",
    );
  });
});


describe("generic budget items", () => {
  for (const name of ["Bonus pool", "QA budget", "Marketing reserve", "QA - Launch", "Bonus · September"]) {
    it(`preserves ${name} as a non-person item`, () => {
      const label = composeDiscordCommitmentLabel({ type: "budget_item", budgetItemName: name });
      const identity = describeDiscordCommitmentIdentity(label);
      assert.equal(identity.type, "budget_item");
      assert.equal(identity.budgetItemName, name);
      assert.equal(isAgreementReviewablePersonLabel(label), false);
    });
  }
});
