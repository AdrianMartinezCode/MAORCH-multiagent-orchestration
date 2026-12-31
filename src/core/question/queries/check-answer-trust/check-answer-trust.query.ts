import type { Caller } from "../../../domain/caller.ts";

export class CheckAnswerTrustQuery {
  constructor(readonly caller: Caller) {}
}
