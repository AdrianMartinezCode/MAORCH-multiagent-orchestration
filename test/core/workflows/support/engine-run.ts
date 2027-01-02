// A started run and the ways to drive it, for the `advance-run*` tests.

import { AdvanceRunCommand } from "../../../../src/features/workflows/commands/advance-run/advance-run.command.ts";
import { FinishNodeCommand } from "../../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import { StartRunCommand } from "../../../../src/features/workflows/commands/start-run/start-run.command.ts";
import type { RunValues } from "../../../../src/features/workflows/domain/model/run.ts";
import { runWorld } from "./engine-fakes.ts";
import { content } from "./shape-use-cases.ts";

export type World = ReturnType<typeof runWorld>;

export const step = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  kind: "agent",
  agent: "builder",
  instructions: `Do ${id}`,
  outcomes: ["done"],
  ...extra,
});

export const endStep = (name: string, result = "success") => ({
  id: name,
  kind: "end",
  name,
  result,
});

export const edge = (
  from: string,
  to: string,
  on = "done",
  extra: Record<string, unknown> = {},
) => ({ from, to, on, ...extra });

/** Starts a drawn run of `t1`; the shape of `content(graph)`. */
export async function startIn(w: World, graph: Record<string, unknown> = {}) {
  const answer = await w.start.execute(
    new StartRunCommand(
      { agent: "builder", task: "t1", project: "p1" },
      { kind: "drawn", content: content(graph) },
    ),
  );
  if (answer.kind !== "started") {
    throw new Error(`not started: ${JSON.stringify(answer)}`);
  }
  return answer.run.id;
}

export async function started(graph: Record<string, unknown> = {}) {
  const w = runWorld();
  await startIn(w, graph);
  return w;
}

/** The one run of the world. */
export function run(w: World) {
  const id = w.runs.list({ limit: 1 })[0]?.id;
  const found = id === undefined ? null : w.runs.get(id);
  if (!found) throw new Error("no run");
  return found;
}

export const attempts = (w: World) => w.runs.attempts(run(w).id);

export const attemptsOf = (w: World, node: string) =>
  attempts(w).filter((a) => a.node === node);

export const advance = (w: World, giveUp = false) =>
  w.advance.execute(new AdvanceRunCommand(run(w).id, giveUp));

export const taskOf = (w: World, node: string) => {
  const id = attemptsOf(w, node).at(-1)?.by?.id;
  if (!id) throw new Error(`${node} has no task`);
  return id;
};

/** The agent of `node` calls finish_node and its task completes. */
export function done(
  w: World,
  node: string,
  outcome = "done",
  outputs: RunValues = {},
) {
  const task = taskOf(w, node);
  const agent = w.nodeTasks.state(task)?.agent as string;
  const answer = w.finishNode.execute(
    new FinishNodeCommand({ agent, task }, outcome, outputs),
  );
  if (answer.kind !== "stored") throw new Error(answer.problems.join("; "));
  w.nodeTasks.set(task, { state: "completed" });
}

/** The messages to the owner. */
export const toOwner = (w: World) =>
  w.ownerThreads.sent.filter((m) => m.thread === "th1");
