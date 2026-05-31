// SMOKE: placeholder test, replaced in EPIC-01-T08.
import { describe, expect, it } from "vitest";

import { PLACEHOLDER_DOMAIN } from "./index.js";

describe("@ledgerarc/domain smoke", () => {
  it("composes the contracts placeholder", () => {
    expect(PLACEHOLDER_DOMAIN).toBe("contracts-domain");
  });
});
