import { DomainError } from "../../../shared/domain.error.ts";
import type { BaseContext, ChainState } from "../interceptor.ts";

/**
 * Runs a hook or the effect of a feature's tool. A `DomainError` it throws is
 * the tool's refusal, answered to the model as its error text: the chain's one
 * place for that (docs/standards/patterns.md). Any other error passes through.
 */
export function refusalAsError<T>(run: () => T): T | { error: string } {
  try {
    return run();
  } catch (e) {
    if (e instanceof DomainError) return { error: e.message };
    throw e;
  }
}

/**
 * `refusalAsError` for a step that may take time: a rejection is a throw. A
 * synchronous answer comes back as it is, so the caller awaits only a promise
 * and a tool that takes no time lets no other call in between its steps.
 */
export function laterRefusalAsError<T>(
  run: () => T | Promise<T>,
): T | { error: string } | Promise<T | { error: string }> {
  const made = refusalAsError(run);
  if (!(made instanceof Promise)) return made;
  return made.catch((e: unknown) =>
    refusalAsError((): never => {
      throw e;
    }),
  );
}

/** Ends a call with an error outcome. */
export const stop = <C extends BaseContext>(
  state: ChainState<C>,
  error: string,
) => {
  state.outcome = { content: `error: ${error}` };
};
