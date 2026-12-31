import type { TurnRecord } from "../../core/turn/domain/model/turn.ts";

/** Committed turns. Their steps are saved through `StepStore` in the same transaction. */
export interface TurnRepo {
  saveTurn(turn: TurnRecord): void;
}
