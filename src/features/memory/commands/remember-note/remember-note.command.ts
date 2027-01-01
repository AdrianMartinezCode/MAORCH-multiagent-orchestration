import type { MemoryTurn } from "../../domain/model/memory-turn.ts";
import type { MemoryScope } from "../../domain/model/topic.ts";

export class RememberNoteCommand {
  constructor(
    readonly turn: MemoryTurn,
    readonly scope: MemoryScope,
    readonly topic: string,
    readonly note: string,
    readonly options: {
      description?: string;
      always?: boolean;
      /** The trigger's message id, kept on a new note. */
      tag?: string;
    } = {},
  ) {}
}
