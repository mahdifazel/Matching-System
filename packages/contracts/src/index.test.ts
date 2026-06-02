// SMOKE: build-graph proof. Real schema tests land in EPIC-02.
import { describe, expect, it } from "vitest";

import { placeholderContracts, type PlaceholderContractName } from "./index.js";

describe("@ledgerarc/contracts smoke", () => {
  it("placeholderContracts returns the typed contract name", () => {
    const name: PlaceholderContractName = placeholderContracts();
    expect(name).toBe("contracts");
  });
});
