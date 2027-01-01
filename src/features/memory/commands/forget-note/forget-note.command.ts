import type { MemoryTurn } from "../../domain/model/memory-turn.ts";
import type { MemoryScope } from "../../domain/model/topic.ts";

export class ForgetNoteCommand {
  constructor(
    readonly turn: MemoryTurn,
    readonly scope: MemoryScope,
    readonly topic: string,
    /** Text the note contains; part of it is enough. */
    readonly note: string,
  ) {}
}
