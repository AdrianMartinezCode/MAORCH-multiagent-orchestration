import type { GateInput } from "../../../gate/domain/model/gate-input.ts";

/** What a grant matches (ADR 0037): the agent and the action list. */
export interface ActionKeyFactory {
  keyOf(input: GateInput): string;
}
