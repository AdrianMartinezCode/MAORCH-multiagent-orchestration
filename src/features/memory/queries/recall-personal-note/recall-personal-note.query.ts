import type { MemoryTurn } from "../../domain/model/memory-turn.ts";

export class RecallPersonalNoteQuery {
  constructor(
    readonly turn: Pick<MemoryTurn, "agent" | "thread">,
    /** The note's file name. */
    readonly topic: string,
  ) {}
}
