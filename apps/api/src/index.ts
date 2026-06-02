// SMOKE: placeholder export, replaced as real API code lands in EPIC-03+.
import { placeholderContracts, type PlaceholderContractName } from "@ledgerarc/contracts";
import { placeholderDomain } from "@ledgerarc/domain";

// AC #2: a type import from @ledgerarc/contracts that produces a compile
// error if the workspace declaration ever stops resolving.
const contractName: PlaceholderContractName = placeholderContracts();

export function placeholderApi(): string {
  return `${contractName}-${placeholderDomain()}-api`;
}
