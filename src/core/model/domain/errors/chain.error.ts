import type { Attempt } from "../model/model-call.ts";

/** Every candidate failed, or one failed in a way no other could fix. */
export class ChainError extends Error {
  constructor(
    readonly chain: string,
    readonly attempts: Attempt[],
    cause?: unknown,
  ) {
    const tried = attempts
      .map((a) => `${a.model}: ${a.outcome}${a.reason ? ` (${a.reason})` : ""}`)
      .join("; ");
    super(`chain ${chain}: no model answered [${tried}]`, { cause });
    this.name = "ChainError";
  }
}
