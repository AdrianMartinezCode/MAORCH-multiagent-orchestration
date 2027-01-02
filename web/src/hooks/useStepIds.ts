import { useEffect, useState } from "react";
import { api } from "../api.ts";

// The step ids of each workflow, read once per page load: a thread or task row
// carries the step's id only, and the chip's "2/5" needs the workflow's list.
// Rows share one request per workflow, so a long list does not fetch per row.
const known = new Map<string, Promise<string[]>>();

function load(name: string): Promise<string[]> {
  const cur = known.get(name);
  if (cur) return cur;
  const read = api.workflow(name).then(
    (w) => w.steps.map((s) => s.id),
    (e) => {
      known.delete(name); // tried again by the next chip
      throw e;
    },
  );
  known.set(name, read);
  return read;
}

/** For tests: forget what was read. */
export function clearStepIds(): void {
  known.clear();
}

/**
 * The step ids of `workflow` in order, or undefined while they load, when the
 * workflow cannot be read, or when `enabled` is false (nothing is fetched).
 */
export function useStepIds(
  workflow: string,
  enabled: boolean,
): string[] | undefined {
  const [found, setFound] = useState<{ of: string; ids: string[] }>();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    load(workflow).then(
      (ids) => alive && setFound({ of: workflow, ids }),
      () => {}, // the chip keeps its words without a place
    );
    return () => {
      alive = false;
    };
  }, [workflow, enabled]);
  return found?.of === workflow ? found.ids : undefined;
}
