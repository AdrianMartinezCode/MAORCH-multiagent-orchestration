import type { Caller } from "../../../domain/caller.ts";

export class WaitForTaskQuery {
  constructor(
    readonly caller: Caller,
    readonly id: string,
    readonly waitSeconds: number,
  ) {}
}
