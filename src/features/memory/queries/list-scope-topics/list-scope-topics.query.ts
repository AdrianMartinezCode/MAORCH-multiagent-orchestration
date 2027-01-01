import type { MemoryScope } from "../../domain/model/topic.ts";

export class ListScopeTopicsQuery {
  constructor(
    readonly agent: string,
    readonly memoryRoot: string,
    readonly repo: string | null,
    readonly scope: MemoryScope,
  ) {}
}
