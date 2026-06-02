// SMOKE: build-graph proof. Real Fastify tests land in EPIC-03+.
import { describe, expect, it } from "vitest";

import { placeholderApi } from "./index.js";

describe("@ledgerarc/api smoke", () => {
  it("composes the contracts + domain workspace imports", () => {
    expect(placeholderApi()).toBe("contracts-contracts-domain-api");
  });

  it("runs in node env (no DOM globals)", () => {
    expect((globalThis as Record<string, unknown>).window).toBeUndefined();
    expect((globalThis as Record<string, unknown>).document).toBeUndefined();
  });
});
