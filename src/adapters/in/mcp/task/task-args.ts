// The arguments several task tools share. `refine` and not `min()`, which
// would add keys to the listed schema.
import { z } from "zod";
import { MAX_WAIT_SECONDS } from "../../../../core/task/domain/model/task-wait.ts";

/** A string argument, trimmed and not empty. */
export const text = (name: string) => {
  const error = `'${name}' must be a non-empty string`;
  return z
    .string({ error })
    .trim()
    .refine((v) => v !== "", { error });
};

/** A number argument, 0 or more. */
export const atLeastZero = (name: string) => {
  const error = `'${name}' must be a number >= 0`;
  return z.number({ error }).refine((v) => v >= 0, { error });
};

export const taskId = text("task_id").describe("The id create_task returned");

export const waitSeconds = atLeastZero("wait_seconds")
  .optional()
  .describe(`Seconds to wait, at most ${MAX_WAIT_SECONDS}`);
