// Runs with nested runs, and the ways to drive them on the fakes.

import { AdvanceRunCommand } from "../../../../src/features/workflows/commands/advance-run/advance-run.command.ts";
import { FinishNodeCommand } from "../../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import type { RunValues } from "../../../../src/features/workflows/domain/model/run.ts";
import { runWorld } from "./engine-fakes.ts";
import { edge, endStep, startIn, step, type World } from "./engine-run.ts";
import { content } from "./shape-use-cases.ts";

/** A `workflow` node that runs the shape `shape`. */
export const sub = (
  id: string,
  shape: string,
  extra: Record<string, unknown> = {},
) => ({ id, kind: "workflow", shape, outcomes: ["done"], ...extra });

/** One agent step `a`, then the end `done`. */
export const simple = (extra: Record<string, unknown> = {}) => ({
  nodes: [step("a", extra), endStep("done")],
  edges: [edge("a", "done")],
});

/** Defines a shape of the tree of `t1` and gives its id. */
export function defined(
  w: World,
  name: string,
  graph: Record<string, unknown> = simple(),
): string {
  return w.shape(content({ name, ...graph })).id;
}

/** The outer graph: the nested shape `shape` at `n`, then the end. */
export const outer = (
  shape: string,
  extra: Record<string, unknown> = {},
  graph: Record<string, unknown> = {},
) => ({
  start: "n",
  nodes: [sub("n", shape, extra), endStep("done")],
  edges: [edge("n", "done")],
  ...graph,
});

/** A world whose owner is at work, with `inner` nested in a started run. */
export async function nestedWorld(
  inner: Record<string, unknown> = simple(),
  node: Record<string, unknown> = {},
  graph: Record<string, unknown> = {},
) {
  const w = runWorld();
  w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
  const shape = defined(w, "inner-flow", inner);
  // A test that writes its own nodes names the nested shape `SHAPE`.
  const drawn = JSON.stringify(outer(shape, node, graph));
  const top = await startIn(w, JSON.parse(drawn.replaceAll("SHAPE", shape)));
  return { w, top, shape };
}

/** Every run of `t1`, the oldest first. */
export const runs = (w: World) =>
  w.runs.ofOwnerTask("t1").flatMap(({ id }) => w.runs.get(id) ?? []);

/** The runs nested in `runId`, the oldest first. */
export const childrenOf = (w: World, runId: string) =>
  runs(w).filter((r) => r.parent?.runId === runId);

export function childOf(w: World, runId: string) {
  const found = childrenOf(w, runId).at(-1);
  if (!found) throw new Error(`${runId} has no nested run`);
  return found;
}

/** One tick of the timer: every open run, the oldest first. */
export async function tick(w: World, times = 1): Promise<void> {
  for (let i = 0; i < times; i++) {
    for (const { id } of w.runs.openRuns()) {
      await w.advance.execute(new AdvanceRunCommand(id, false));
    }
  }
}

export const attemptOf = (w: World, runId: string, node: string) => {
  const found = w.runs.attempts(runId).findLast((a) => a.node === node);
  if (!found) throw new Error(`no attempt of ${node} in ${runId}`);
  return found;
};

export function taskIn(w: World, runId: string, node = "a"): string {
  const { by } = attemptOf(w, runId, node);
  if (by?.kind !== "task") throw new Error(`${node} has no task`);
  return by.id;
}

/** The agent of the step calls finish_node and its task completes. */
export function finish(
  w: World,
  runId: string,
  node = "a",
  outcome = "done",
  outputs: RunValues = {},
): void {
  const task = taskIn(w, runId, node);
  const agent = w.nodeTasks.state(task)?.agent as string;
  const answer = w.finishNode.execute(
    new FinishNodeCommand({ agent, task }, outcome, outputs),
  );
  if (answer.kind !== "stored") throw new Error(answer.problems.join("; "));
  w.nodeTasks.set(task, { state: "completed" });
}
