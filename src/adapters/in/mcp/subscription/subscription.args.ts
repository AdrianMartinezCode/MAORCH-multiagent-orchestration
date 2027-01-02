// The argument `subscribe` and `unsubscribe` share.
import { z } from "zod";

const error = "'target' must be a non-empty string";

/** Not `text()`, which trims: the "bad target" text shows the target as given. */
export const target = z
  .string({ error })
  .refine((v) => v.trim() !== "", { error })
  .describe(
    "task:<id> (or the bare t_… id; the task and every task below it), agent:<id> (that agent's tasks) or thread:task:<id>",
  );
