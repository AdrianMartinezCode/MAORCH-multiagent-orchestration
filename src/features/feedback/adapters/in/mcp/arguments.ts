// What the external feedback tools share in their arguments.

import { InvalidFeedbackError } from "../../../domain/errors/invalid-feedback.error.ts";

export const taskId = {
  type: "string",
  description: "The id create_task returned",
};

export const str = (v: unknown, name: string): string => {
  if (typeof v !== "string" || v.trim() === "") {
    throw new InvalidFeedbackError(`'${name}' must be a non-empty string`);
  }
  return v.trim();
};
