import type { ActionKeyFactory } from "../../../core/approval/ports/out/action-key.factory.ts";
import type { GateInput } from "../../../core/gate/domain/model/gate-input.ts";
import { actionKey } from "./facts.ts";

/** The key is built from the action's Prolog term, so it is made here. */
export class SwiplActionKeyFactory implements ActionKeyFactory {
  keyOf(input: GateInput): string {
    return actionKey(input);
  }
}
