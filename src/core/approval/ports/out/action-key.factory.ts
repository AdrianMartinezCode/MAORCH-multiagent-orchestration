import type { GateInput } from "../../../../ports/gate.ts";

/** What a grant matches (ADR 0037): the agent and the action list. */
export interface ActionKeyFactory {
  keyOf(input: GateInput): string;
}
