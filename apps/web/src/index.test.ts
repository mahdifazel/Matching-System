// SMOKE: placeholder test, replaced in EPIC-01-T08.
import { describe, expect, it } from "vitest";

import { PLACEHOLDER_WEB } from "./index.js";

describe("@ledgerarc/web smoke", () => {
  it("composes contracts + ui placeholders", () => {
    expect(PLACEHOLDER_WEB).toBe("contracts-ui-web");
  });

  it("has DOM available via jsdom env", () => {
    const el = document.createElement("div");
    el.setAttribute("data-test", "smoke");
    document.body.appendChild(el);
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute("data-test", "smoke");
  });
});
