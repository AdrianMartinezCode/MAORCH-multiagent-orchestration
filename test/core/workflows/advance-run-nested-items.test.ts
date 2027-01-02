// `for_each` on a `workflow` node: a run of its own for each item.
import { describe, expect, it } from "vitest";
import { CancelRunCommand } from "../../../src/features/workflows/commands/cancel-run/cancel-run.command.ts";
import { DecideNodeCommand } from "../../../src/features/workflows/commands/decide-node/decide-node.command.ts";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import type { RunValues } from "../../../src/features/workflows/domain/model/run.ts";
import { runWorld } from "./support/engine-fakes.ts";
import { edge, endStep, step, type World } from "./support/engine-run.ts";
import {
  attemptOf,
  childrenOf,
  defined,
  finish,
  outer,
  simple,
  tick,
} from "./support/nested.ts";
import { content } from "./support/shape-use-cases.ts";

const target = {
  name: "target",
  type: "text",
  description: "",
  required: true,
};
const list = { name: "list", type: "list", description: "", required: true };
const inner = { parameters: [target], ...simple() };

async function going(
  node: Record<string, unknown> = {},
  items: readonly string[] = ["a1", "b2", "c3"],
  graph: Record<string, unknown> = inner,
) {
  const w = runWorld();
  w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
  const shape = defined(w, "inner-flow", graph);
  const answer = await w.start.execute(
    new StartRunCommand(
      { agent: "builder", task: "t1", project: "p1" },
      {
        kind: "drawn",
        content: content({
          parameters: [list],
          ...outer(shape, {
            for_each: { over: { parameter: "list" }, at_once: 2 },
            with: { target: { item: true } },
            ...node,
          }),
        }),
      },
      { list: items } as RunValues,
    ),
  );
  if (answer.kind !== "started") throw new Error(JSON.stringify(answer));
  await tick(w, 2);
  return { w, top: answer.run.id };
}

const targets = (w: World, top: string) =>
  childrenOf(w, top).map((r) => r.state.parameters["target"]);

describe("a workflow node with for_each", () => {
  it("runs one nested run for each item, at_once at a time", async () => {
    const { w, top } = await going();
    expect(targets(w, top)).toEqual(["a1", "b2"]);
    const [first, second] = childrenOf(w, top);
    finish(w, first?.id as string);
    await tick(w, 3);
    expect(targets(w, top)).toEqual(["a1", "b2", "c3"]);
    const third = childrenOf(w, top)[2];
    finish(w, second?.id as string);
    finish(w, third?.id as string);
    await tick(w, 3);
    expect(w.runs.get(top)).toMatchObject({
      status: "ended",
      result: "success",
    });
  });

  it("gives each item its part of the budget", async () => {
    const { w, top } = await going({ budget_usd: 3 });
    expect(childrenOf(w, top).map((r) => r.budgetUsd)).toEqual([1, 1]);
  });

  it("tries each item again on its own, then holds it", async () => {
    const short = {
      parameters: [target],
      limits: { max_executions: 1 },
      nodes: [step("a"), step("b"), endStep("done")],
      edges: [edge("a", "b"), edge("b", "done")],
    };
    const { w, top } = await going({}, ["a1"], short);
    for (let i = 0; i < 2; i++) {
      finish(w, childrenOf(w, top).at(-1)?.id as string);
      await tick(w, 3);
    }
    expect(targets(w, top)).toEqual(["a1", "a1"]);
    expect(w.runs.attempts(top)).toContainEqual(
      expect.objectContaining({ item: 0, try: 2, state: "ended" }),
    );
    // Every item failed, so the node is the owner's to decide.
    expect(attemptOf(w, top, "n")).toMatchObject({ state: "held" });
  });

  it("holds the item of a canceled run, and decides it", async () => {
    const { w, top } = await going();
    const second = childrenOf(w, top)[1]?.id as string;
    w.cancel.execute(new CancelRunCommand(second, "human"));
    await tick(w, 2);
    const answer = w.decide.execute(
      new DecideNodeCommand(
        { agent: "builder", task: "t1" },
        top,
        "n",
        { kind: "again" },
        { item: 2 },
      ),
    );
    expect(answer).toEqual({ kind: "decided" });
    // Its place went to the third item, so it waits for the next one.
    finish(w, childrenOf(w, top)[0]?.id as string);
    await tick(w, 3);
    expect(targets(w, top)).toEqual(["a1", "b2", "c3", "b2"]);
  });
});
