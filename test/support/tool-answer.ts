// For a test that calls a feature tool's hook directly: the chain, not the tool,
// answers a refusal as the model reads it.
import { refusalAsError } from "../../src/core/engine/tool-call/steps/stop.ts";

export function toolAnswer(execute: () => string): string {
  const made = refusalAsError(execute);
  return typeof made === "string" ? made : `error: ${made.error}`;
}
