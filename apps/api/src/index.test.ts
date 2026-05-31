// SMOKE: placeholder test, replaced in EPIC-01-T08.
import { describe, expect, it } from "vitest";

import { PLACEHOLDER_API } from "./index.js";

describe("@ledgerarc/api smoke", () => {
  it("composes contracts + domain placeholders", () => {
    expect(PLACEHOLDER_API).toBe("contracts-contracts-domain-api");
  });

  it("backend env has no DOM globals", () => {
    expect(typeof globalThis).toBe("object");
    // jsdom would expose `window`; node env must not
    expect((globalThis as Record<string, unknown>).window).toBeUndefined();
  });
});
