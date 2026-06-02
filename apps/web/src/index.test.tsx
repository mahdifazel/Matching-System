// SMOKE: build-graph proof. Real portal tests land in EPIC-17+.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PlaceholderApp } from "./index.js";

describe("@ledgerarc/web smoke", () => {
  it("renders the PlaceholderUI component from @ledgerarc/ui", () => {
    render(<PlaceholderApp />);
    const node = screen.getByTestId("placeholder-ui");
    expect(node).toBeInTheDocument();
    expect(node).toHaveTextContent("Hello, contracts!");
  });
});
