// The limits of a tree of runs: one count of executions against the cap of the
// outermost run, and the hours of every run above.
import { describe, expect, it } from "vitest";
import { runWorld } from "./support/engine-fakes.ts";
import { edge, endStep, startIn, step, toOwner } from "./support/engine-run.ts";
import {
  attemptOf,
  childOf,
  childrenOf,
  defined,
  finish,
  nestedWorld,
  outer,
  runs,
  simple,
  sub,
  tick,
} from "./support/nested.ts";

const twoSteps = {
  nodes: [step("a"), step("b"), endStep("done")],
  edges: [edge("a", "b"), edge("b", "done")],
};

const open = (w: Parameters<typeof runs>[0]) =>
  runs(w).filter((r) => r.status === "open");

describe("one count of executions for the whole tree", () => {
  it("stops the nested run at the cap of the outermost one", async () => {
    const { w, top } = await nestedWorld(
      {
        nodes: [step("a"), step("b"), step("c"), endStep("done")],
        edges: [edge("a", "b"), edge("b", "c"), edge("c", "done")],
      },
      {},
      { limits: { max_executions: 3 } },
    );
    await tick(w, 2);
    const child = childOf(w, top);
    finish(w, child.id, "a");
    await tick(w);
    finish(w, child.id, "b");
    await tick(w, 2);
    expect(w.nodeTasks.created).toHaveLength(2);
    expect(childrenOf(w, top)).toHaveLength(1);
    expect(w.runs.get(child.id)).toMatchObject({
      status: "ended",
      result: "stopped",
    });
    expect(attemptOf(w, top, "n").state).toBe("held");
  });

  it("stops the outer run at what the nested one used", async () => {
    const { w, top } = await nestedWorld(
      simple(),
      {},
      {
        limits: { max_executions: 2 },
        nodes: [sub("n", "SHAPE"), step("x"), endStep("done")],
        edges: [edge("n", "x"), edge("x", "done")],
      },
    );
    await tick(w, 2);
    finish(w, childOf(w, top).id);
    await tick(w, 3);
    expect(w.nodeTasks.created).toHaveLength(1);
    expect(w.runs.get(top)).toMatchObject({
      status: "ended",
      result: "stopped",
    });
  });

  it("counts a second try of a nested step, and stores nothing of it", async () => {
    const { w, top } = await nestedWorld(
      simple({ retry: 3 }),
      {},
      { limits: { max_executions: 3 } },
    );
    await tick(w, 2);
    const child = childOf(w, top);
    for (let i = 0; i < 3; i++) {
      for (const [id, state] of w.nodeTasks.states) {
        if (state.state === "working") {
          w.nodeTasks.set(id, { state: "failed", error: "broke" });
        }
      }
      await tick(w, 2);
    }
    expect(w.nodeTasks.created).toHaveLength(2);
    expect(w.runs.get(child.id)?.state).not.toHaveProperty("tree");
  });
});

describe("the hours of every run above", () => {
  it("start nothing new in a nested run after them", async () => {
    const { w, top } = await nestedWorld(
      twoSteps,
      {},
      { limits: { hours: 1 } },
    );
    await tick(w, 2);
    w.clock.pass(61);
    finish(w, childOf(w, top).id, "a");
    await tick(w, 4);
    expect(w.nodeTasks.created).toHaveLength(1);
    expect(open(w)).toEqual([]);
    expect(w.runs.get(top)).toMatchObject({ result: "stopped" });
  });

  it("of the middle run reach the run below it", async () => {
    const w = runWorld();
    w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
    const bottom = defined(w, "bottom-flow", twoSteps);
    const middle = defined(w, "middle-flow", {
      ...outer(bottom),
      limits: { hours: 1 },
    });
    const top = await startIn(w, outer(middle));
    await tick(w, 3);
    const low = childOf(w, childOf(w, top).id).id;
    w.clock.pass(61);
    finish(w, low, "a");
    await tick(w, 2);
    expect(w.nodeTasks.created).toHaveLength(1);
    expect(w.runs.get(low)).toMatchObject({ status: "ended" });
  });

  it("are named to the owner by a nested run that waits for them", async () => {
    const { w, top } = await nestedWorld(
      {
        start: "s",
        nodes: [step("s"), step("a"), step("b"), step("c"), endStep("done")],
        edges: [
          edge("s", "a"),
          edge("s", "b"),
          edge("a", "c"),
          edge("c", "done"),
          edge("b", "done"),
        ],
      },
      {},
      { limits: { hours: 1 } },
    );
    await tick(w, 2);
    const child = childOf(w, top).id;
    finish(w, child, "s");
    await tick(w);
    w.clock.pass(61);
    finish(w, child, "a");
    await tick(w);
    const told = toOwner(w)
      .map((m) => m.body)
      .join("\n");
    expect(told).toContain(
      `the time of run \`${top}\` above it is over, 1 hours`,
    );
    expect(told).toContain(
      `give run \`${top}\` more hours (\`limits.hours\`) with \`workflow\` (\`action: "revise"\`, \`run: "${top}"\`)`,
    );
    expect(told).not.toContain("give it more hours");
  });
});
