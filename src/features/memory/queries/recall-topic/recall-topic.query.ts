import type { MemoryTurn } from "../../domain/model/memory-turn.ts";
import type { MemoryScope } from "../../domain/model/topic.ts";

export class RecallTopicQuery {
  constructor(
    readonly turn: MemoryTurn,
    readonly scope: MemoryScope,
    readonly topic: string,
  ) {}
}
