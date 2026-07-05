import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isAgreementReviewablePersonLabel } from "./commitment-person-slot";

describe("isAgreementReviewablePersonLabel", () => {
  it("keeps named person commitments in the agreement review queue", () => {
    assert.equal(isAgreementReviewablePersonLabel("Umar - Management"), true);
    assert.equal(isAgreementReviewablePersonLabel("Umar · Management"), true);
  });

  it("filters open slots and budget lines out of the agreement review queue", () => {
    assert.equal(isAgreementReviewablePersonLabel("OPEN · Scripter"), false);
    assert.equal(isAgreementReviewablePersonLabel("??? · UI Designer"), false);
    assert.equal(isAgreementReviewablePersonLabel("Ads"), false);
  });
});
