import type { BaseContext, ChainState } from "../interceptor.ts";

/** Ends a call with an error outcome. */
export const stop = <C extends BaseContext>(
  state: ChainState<C>,
  error: string,
) => {
  state.outcome = { content: `error: ${error}` };
};
