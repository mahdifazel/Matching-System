// SMOKE: placeholder test, replaced in EPIC-01-T08.
import { describe, expect, it } from "vitest";

import { PLACEHOLDER_UI } from "./index.js";

describe("@ledgerarc/ui smoke", () => {
  it("exports the placeholder string", () => {
    expect(PLACEHOLDER_UI).toBe("ui");
  });

  it("has DOM available via jsdom env", () => {
    expect(typeof document).toBe("object");
    const el = document.createElement("span");
    el.textContent = "hello";
    document.body.appendChild(el);
    // jest-dom matcher proves the setup file loaded
    expect(el).toBeInTheDocument();
    expect(el).toHaveTextContent("hello");
  });
});
