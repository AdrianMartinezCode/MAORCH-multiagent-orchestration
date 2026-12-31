import { RulesLoadError } from "../../../core/gate/domain/errors/rules-load.error.ts";

/** Prints an error unless the rules loader already did. */
export function reportRulesError(err: unknown): void {
  if (err instanceof RulesLoadError) return;
  process.stderr.write(`gate: rules_error: ${String(err)}\n`);
}
