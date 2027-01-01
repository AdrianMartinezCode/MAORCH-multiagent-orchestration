// The query string of `GET /external/notices`.
import { z } from "zod";
import type { Caller } from "../../../../core/shared/caller.ts";
import { WaitForNoticesCommand } from "../../../../core/subscription/commands/wait-for-notices/wait-for-notices.command.ts";
import { isSessionId } from "../../../../core/subscription/domain/model/subscription.ts";
import { wrongShape } from "../error.mapper.ts";

// No session is the empty one, and no wait is none.
const session = z
  .string()
  .default("")
  .refine((s) => s === "" || isSessionId(s));
const wait = z.coerce
  .number()
  .default(0)
  .refine((n) => Number.isFinite(n) && n >= 0);

export class WaitForNoticesRequest {
  private constructor(
    private readonly session: string,
    private readonly wait: number,
  ) {}

  static parse(
    rawSession: string | undefined,
    rawWait: string | undefined,
  ): WaitForNoticesRequest {
    const asked = session.safeParse(rawSession);
    if (!asked.success) throw wrongShape("bad session");
    const seconds = wait.safeParse(rawWait ?? 0);
    if (!seconds.success) throw wrongShape("wait must be a number >= 0");
    return new WaitForNoticesRequest(asked.data, seconds.data);
  }

  toCommand(
    caller: Caller,
    pollMs: number,
    signal: AbortSignal,
  ): WaitForNoticesCommand {
    return new WaitForNoticesCommand(
      { caller, session: this.session },
      this.wait,
      pollMs,
      signal,
    );
  }
}
