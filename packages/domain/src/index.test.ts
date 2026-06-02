// SMOKE: build-graph proof. Real domain tests land in EPIC-10+.
import { describe, expect, it } from "vitest";

import { placeholderDomain } from "./index.js";

describe("@ledgerarc/domain smoke", () => {
  it("composes the contracts placeholder via the workspace import", () => {
    expect(placeholderDomain()).toBe("contracts-domain");
  });
});
