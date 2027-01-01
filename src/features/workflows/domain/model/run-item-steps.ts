// What happens to one item of a `for_each`: it finishes, fails, is held,
// released, or decided by the owner.

import { InvalidRunStepError } from "../errors/invalid-run-step.error.ts";
import {
  executionsUsed,
  type HoldReason,
  maxExecutionsOf,
  maxRunsOf,
  type RunItem,
  type RunValues,
  type WorkflowRun,
  withExecution,
} from "./run.ts";
import {
  endIfDone,
  failureStops,
  freePlaces,
  itemAt,
} from "./run-items-node.ts";
import { returnProblems } from "./run-outputs.ts";

export type ItemDecision =
  /** An outcome of the node, with the outputs it declares. */
  | {
      readonly kind: "take";
      readonly on: string;
      readonly outputs?: RunValues;
    }
  | { readonly kind: "again" }
  /** Count it as failed. */
  | { readonly kind: "fail"; readonly error?: string };

type ItemStep = ReturnType<typeof itemAt>;

function itemIn(
  run: WorkflowRun,
  node: string,
  index: number,
  state: "running" | "held",
): ItemStep {
  const step = itemAt(run, node, index);
  if (step.item.state !== state) {
    throw new InvalidRunStepError(
      `item ${index + 1} of node ${node} is not ${state}`,
    );
  }
  return step;
}

/** The run with the item of `step` in `state`, no longer held or queued. */
function moved(
  run: WorkflowRun,
  { execution, items, index, item }: ItemStep,
  state: RunItem["state"],
  fields: Partial<RunItem> = {},
): WorkflowRun {
  const { heldFor: _, queued: __, ...rest } = item;
  const next: RunItem = { ...rest, ...fields, state };
  return withExecution(run, { ...execution, items: items.with(index, next) });
}

/** What an item returned, checked against the node's own declaration. */
function finished(
  run: WorkflowRun,
  step: ItemStep,
  outcome: string,
  outputs: RunValues,
): WorkflowRun {
  const { found, index } = step;
  const problems = returnProblems(
    found.outcomes,
    found.outputs ?? [],
    outcome,
    outputs,
  );
  if (problems.length > 0) {
    throw new InvalidRunStepError(
      `node ${found.id}, item ${index + 1}: ${problems.join("; ")}`,
    );
  }
  return endIfDone(moved(run, step, "ended", { outcome, outputs }), found);
}

function failed(run: WorkflowRun, step: ItemStep, error: string): WorkflowRun {
  return endIfDone(moved(run, step, "ended", { error }), step.found);
}

export function finishItem(
  run: WorkflowRun,
  node: string,
  index: number,
  outcome: string,
  outputs: RunValues = {},
): WorkflowRun {
  const step = itemIn(run, node, index, "running");
  return finished(run, step, outcome, outputs);
}

/** The running item failed after its retries. */
export function failItem(
  run: WorkflowRun,
  node: string,
  index: number,
  error: string,
): WorkflowRun {
  return failed(run, itemIn(run, node, index, "running"), error);
}

/** The running item now waits; its place is free for another. */
export function holdItem(
  run: WorkflowRun,
  node: string,
  index: number,
  heldFor: HoldReason,
): WorkflowRun {
  const step = itemIn(run, node, index, "running");
  return moved(run, step, "held", { heldFor });
}

/** A held item goes on, at once or when a place is free. */
export function releaseItem(
  run: WorkflowRun,
  node: string,
  index: number,
): WorkflowRun {
  const step = itemIn(run, node, index, "held");
  return freePlaces(step.found, step.items) > 0
    ? moved(run, step, "running")
    : moved(run, step, "waiting", { queued: "resume" });
}

function runItemAgain(run: WorkflowRun, step: ItemStep): WorkflowRun {
  const { found, items, index, item } = step;
  const which = `item ${index + 1} of node ${found.id}`;
  if (failureStops(found, items)) {
    throw new InvalidRunStepError(
      `${which} cannot run again: another one failed, so the node fails`,
    );
  }
  if (
    item.runs >= maxRunsOf(run.graph, found.id) ||
    executionsUsed(run) >= maxExecutionsOf(run.graph)
  ) {
    throw new InvalidRunStepError(`${which} cannot run again: a cap`);
  }
  const runs = item.runs + 1;
  return freePlaces(found, items) > 0
    ? moved(run, step, "running", { runs })
    : moved(run, step, "waiting", { runs, queued: "again" });
}

/** What the owner decides on an item held for them. */
export function decideItem(
  run: WorkflowRun,
  node: string,
  index: number,
  decision: ItemDecision,
): WorkflowRun {
  const step = itemIn(run, node, index, "held");
  if (step.item.heldFor !== "owner") {
    throw new InvalidRunStepError(
      `item ${index + 1} of node ${node} is not held for its owner`,
    );
  }
  switch (decision.kind) {
    case "take":
      return finished(run, step, decision.on, decision.outputs ?? {});
    case "again":
      return runItemAgain(run, step);
    case "fail":
      return failed(
        run,
        step,
        decision.error ?? "its owner counted it as failed",
      );
  }
}
