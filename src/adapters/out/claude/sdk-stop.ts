// What stops an Agent SDK run: a cancel, its own time limit, or its stream.

import { errorMessage } from "../headless/error-message.ts";

/** The first reason given wins. `dispose` drops the timer and the listener. */
export function sdkStop(signal: AbortSignal | undefined, timeoutMs: number) {
  const abortController = new AbortController();
  let reason: string | undefined;
  let timedOut = false;
  const stop = (why: string) => {
    reason ??= why;
    abortController.abort(new Error(why));
  };
  const onAbort = () => stop(errorMessage(signal?.reason ?? "cancelled"));
  signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => {
    // Only when nothing else stopped the run first (ADR 0116).
    timedOut = reason === undefined;
    stop(`claude timed out after ${timeoutMs} ms`);
  }, timeoutMs);
  return {
    abortController,
    stop,
    reason: () => reason,
    timedOut: () => timedOut,
    dispose: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    },
  };
}

export type SdkStop = ReturnType<typeof sdkStop>;
