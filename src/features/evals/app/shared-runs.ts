// One computation for identical requests, never one older than the request
// (ADR 0188). Nothing is kept after a run ends.

/** Computes a value; it calls `reading` right before it first reads the data. */
export type SharedRun<T> = (reading: () => void) => Promise<T>;

/**
 * Per key: a request joins the run that has not started to read yet. Once it
 * reads, a write may come too late for it, so later requests share one new run,
 * which starts when the current one ends.
 */
export function sharedRuns<T>(): (
  key: string,
  run: SharedRun<T>,
) => Promise<T> {
  const joinable = new Map<string, Promise<T>>();
  const newest = new Map<string, Promise<T>>();
  return (key, run) => {
    const joined = joinable.get(key);
    if (joined) return joined;
    const before = newest.get(key);
    const drop = (from: Map<string, Promise<T>>) => {
      if (from.get(key) === result) from.delete(key);
    };
    const start = () => run(() => drop(joinable));
    const result: Promise<T> = (before ?? Promise.resolve()).then(start, start);
    joinable.set(key, result);
    newest.set(key, result);
    const end = () => {
      drop(joinable);
      drop(newest);
    };
    result.then(end, end);
    return result;
  };
}
