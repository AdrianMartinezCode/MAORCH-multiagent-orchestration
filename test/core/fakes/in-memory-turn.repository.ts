import { SUBAGENT_TOOLS } from "../../../src/core/turn/domain/model/subagent.ts";
import type { TurnRecord } from "../../../src/core/turn/domain/model/turn.ts";
import type { TurnStep } from "../../../src/core/turn/domain/model/turn-step.ts";
import type { TurnRepository } from "../../../src/core/turn/ports/out/turn.repository.ts";

/** A copy as SQLite reads it back: through JSON. */
const asJson = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export type SavedTurn = { turn: TurnRecord; steps: TurnStep[]; at: string };

/** Behaves as the SQLite one: see test/turn-repositories.contract.test.ts. */
export class InMemoryTurnRepository implements TurnRepository {
  private readonly items = new Map<string, SavedTurn>();

  save(turn: TurnRecord, steps: TurnStep[]): void {
    const at = new Date().toISOString();
    this.items.set(turn.messageId, asJson({ turn, steps, at }));
  }

  steps(messageId: string): TurnStep[] {
    return asJson(this.items.get(messageId)?.steps ?? []);
  }

  subagentSteps(messageId: string): TurnStep[] {
    return this.steps(messageId).filter(
      (s) =>
        s.parent !== undefined ||
        (s.kind === "tool_call" && SUBAGENT_TOOLS.includes(s.name)),
    );
  }

  /** Every saved turn with when it was saved; for the reader fake. */
  saved(): SavedTurn[] {
    return asJson([...this.items.values()]);
  }
}
