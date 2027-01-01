import type { UseCase } from "../../shared/use-case.ts";
import type { DenyTurnCommand } from "./deny-turn.command.ts";

/** Records the gate's refusal of a turn and fails its message, together. */
export interface DenyTurnPort extends UseCase<DenyTurnCommand, void> {}
