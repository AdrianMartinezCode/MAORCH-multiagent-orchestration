import type { TurnRecord } from "../../domain/model/turn.ts";
import type { TurnStep } from "../../domain/model/turn-step.ts";

/** Committed turns with their steps (ADR 0045). */
export interface TurnRepository {
  /** Writes a turn and its steps. Runs inside the caller's transaction. */
  save(turn: TurnRecord, steps: TurnStep[]): void;
  /** The steps of the turn that delivered `messageId`, in order. */
  steps(messageId: string): TurnStep[];
  /**
   * Only the steps the subagent queries read, in order: subagent tool calls
   * and steps with a `parent`. For the graph and subagents routes.
   */
  subagentSteps(messageId: string): TurnStep[];
}
