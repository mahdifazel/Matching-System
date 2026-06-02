// SMOKE: build-graph proof. Real component tests land per primitive in EPIC-04.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PlaceholderUI } from "./index.js";

describe("@ledgerarc/ui smoke", () => {
  it("renders the default greeting via React Testing Library", () => {
    render(<PlaceholderUI />);
    expect(screen.getByTestId("placeholder-ui")).toBeInTheDocument();
    expect(screen.getByTestId("placeholder-ui")).toHaveTextContent("Hello, world!");
  });

  it("accepts a custom name prop", () => {
    render(<PlaceholderUI name="LedgerArc" />);
    expect(screen.getByTestId("placeholder-ui")).toHaveTextContent("Hello, LedgerArc!");
  });
});
