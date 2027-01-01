// A task's trace as the evals team reads it (ADR 0162 §6, ADR 0168 §5): its
// input, result and tool calls. A trace that is too long keeps its first steps,
// its last ones and every denied step, with a marker for each gap, and `offset`
// reads a page of the steps from there.
import {
  ARGS_CAP,
  cutMiddle,
  KEEP_FIRST_STEPS,
  MAX_ITEM_CHARS,
  TEXT_CAP,
  type TrajectoryStep,
} from "./judge.ts";

/** The task fields a trace needs. */
export type TraceTask = {
  id: string;
  agent: string;
  input: string;
  result?: string;
};

/** The denied steps may take this share of the size cap, so the tail keeps room. */
const DENIED_SHARE = 0.75;

const gap = (from: number, to: number): TrajectoryStep => ({
  tool: "[cut]",
  args: `[…steps ${from}-${to} cut (${to - from + 1}); read them with offset ${from}…]`,
  decision: "allow",
});

/** The steps at `kept` (sorted indexes), with a marker for each run of steps left out. */
function render(
  steps: readonly TrajectoryStep[],
  kept: readonly number[],
): TrajectoryStep[] {
  const out: TrajectoryStep[] = [];
  let next = 0;
  for (const i of kept) {
    if (i > next) out.push(gap(next, i - 1));
    out.push(steps[i] as TrajectoryStep);
    next = i + 1;
  }
  if (next < steps.length) out.push(gap(next, steps.length - 1));
  return out;
}

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

/** The steps of a trace that is too long: the first ones, the denied ones, then as many of the last as fit. */
function summary(
  steps: readonly TrajectoryStep[],
  fits: (list: TrajectoryStep[], share?: number) => boolean,
): TrajectoryStep[] {
  if (fits([...steps])) return [...steps];
  const kept = new Set(range(0, KEEP_FIRST_STEPS));
  const sorted = () => [...kept].sort((a, b) => a - b);
  steps.forEach((s, i) => {
    if (s.decision !== "deny" || kept.has(i)) return;
    kept.add(i);
    if (!fits(render(steps, sorted()), DENIED_SHARE)) kept.delete(i);
  });
  let tail = 0;
  while (tail < steps.length) {
    const i = steps.length - 1 - tail;
    if (kept.has(i)) {
      tail++;
      continue;
    }
    kept.add(i);
    if (!fits(render(steps, sorted()))) {
      kept.delete(i);
      break;
    }
    tail++;
  }
  return render(steps, sorted());
}

/** A page of steps from `offset`, as many as fit; `next` is where the following page starts. */
function page(
  steps: readonly TrajectoryStep[],
  offset: number,
  fits: (list: TrajectoryStep[]) => boolean,
): { steps: TrajectoryStep[]; next?: number } {
  let end = offset + 1;
  while (end < steps.length && fits(steps.slice(offset, end + 1))) end++;
  return {
    steps: steps.slice(offset, end),
    ...(end < steps.length && { next: end }),
  };
}

/**
 * The trace as JSON text, from the task and all the steps of its thread; an
 * error when `offset` (from 0) is past the last step.
 */
export function traceText(
  task: TraceTask,
  trajectory: readonly TrajectoryStep[],
  offset?: number,
): { text: string } | { error: string } {
  const steps = trajectory.map((s) => ({
    ...s,
    args: cutMiddle(s.args, ARGS_CAP),
  }));
  if (offset !== undefined && offset > 0 && offset >= steps.length) {
    return {
      error: `offset ${offset} is past the last step of task ${task.id} (${steps.length} steps)`,
    };
  }
  const size = (head: object, list: TrajectoryStep[]) =>
    JSON.stringify({ ...head, steps: list }).length;

  if (offset !== undefined && offset > 0) {
    const head = {
      taskId: task.id,
      agent: task.agent,
      totalSteps: steps.length,
      offset,
    };
    const read = page(
      steps,
      offset,
      (list) => size(head, list) <= MAX_ITEM_CHARS,
    );
    return { text: JSON.stringify({ ...head, ...read }) };
  }
  const head = {
    taskId: task.id,
    agent: task.agent,
    input: cutMiddle(task.input, TEXT_CAP),
    result: cutMiddle(task.result ?? "", TEXT_CAP),
    totalSteps: steps.length,
  };
  const kept = summary(
    steps,
    (list, share = 1) => size(head, list) <= MAX_ITEM_CHARS * share,
  );
  return { text: JSON.stringify({ ...head, steps: kept }) };
}

/** What a reader of a task is told when it is a held-out run's. */
export const heldOutTask = (id: string): string =>
  `task ${id} belongs to a held-out run: its content is not shown`;
