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

/** Ends a call with an error outcome. */
export const stop = <C extends BaseContext>(
  state: ChainState<C>,
  error: string,
) => {
  state.outcome = { content: `error: ${error}` };
};
