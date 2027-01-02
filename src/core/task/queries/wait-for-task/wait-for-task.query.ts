import type { Caller } from "../../../shared/caller.ts";

export class WaitForTaskQuery {
  constructor(
    readonly caller: Caller,
    readonly id: string,
    readonly waitSeconds: number,
  ) {}
}
