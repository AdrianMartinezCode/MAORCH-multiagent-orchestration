// What the external feedback tools share in their arguments.

import { RefusedError } from "../../../../../core/shared/refused.error.ts";

export const taskId = {
  type: "string",
  description: "The id create_task returned",
};

export const str = (v: unknown, name: string): string => {
  if (typeof v !== "string" || v.trim() === "") {
    throw new RefusedError(`'${name}' must be a non-empty string`, "invalid");
  }
  return v.trim();
};
