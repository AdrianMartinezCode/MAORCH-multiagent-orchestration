// The refusals of the arguments an outside session gives the evals tools.
import { RefusedError } from "../../../../../core/shared/refused.error.ts";

export const bad = (message: string): never => {
  throw new RefusedError(message, "invalid");
};

export const text = (args: Record<string, unknown>, name: string): string => {
  const v = args[name];
  if (typeof v !== "string" || v.trim() === "") {
    return bad(`'${name}' must be a non-empty string`);
  }
  return v.trim();
};
