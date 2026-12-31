/** What `run` throws, as `[class, message]`; null when it does not throw. */
export function refusal(run: () => unknown): [unknown, string] | null {
  try {
    run();
  } catch (e) {
    if (e instanceof Error) return [e.constructor, e.message];
    throw e;
  }
  return null;
}
