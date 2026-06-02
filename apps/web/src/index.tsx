// SMOKE: placeholder app surface, replaced as portal screens land in EPIC-17+.

import { placeholderContracts } from "@ledgerarc/contracts";
import { PlaceholderUI } from "@ledgerarc/ui";

import type { ReactElement } from "react";

export function PlaceholderApp(): ReactElement {
  const name = placeholderContracts();
  return <PlaceholderUI name={name} />;
}
