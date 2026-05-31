// SMOKE: placeholder test, replaced in EPIC-01-T08.
import { describe, expect, it } from "vitest";

import { PLACEHOLDER_CONTRACTS } from "./index.js";

describe("@ledgerarc/contracts smoke", () => {
  it("exports the placeholder string", () => {
    expect(PLACEHOLDER_CONTRACTS).toBe("contracts");
  });
});
