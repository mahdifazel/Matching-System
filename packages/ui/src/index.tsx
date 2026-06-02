// SMOKE: placeholder component, replaced by the real design system in EPIC-04.
import type { ReactElement } from "react";

export interface PlaceholderUIProps {
  name?: string;
}

export function PlaceholderUI({ name = "world" }: PlaceholderUIProps): ReactElement {
  return <span data-testid="placeholder-ui">Hello, {name}!</span>;
}
