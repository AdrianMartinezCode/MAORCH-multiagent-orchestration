// A nested run is raised only as far as every run above it has money that is
// neither spent nor promised to other open steps.
import { describe, expect, it } from "vitest";
import { ReviseRunCommand } from "../../../src/features/workflows/commands/revise-run/revise-run.command.ts";
import { runWorld } from "./support/engine-fakes.ts";
import {
  edge,
  endStep,
  startIn,
  step,
  type World,
} from "./support/engine-run.ts";
import {
  attemptOf,
  childOf,
  defined,
  finish,
  nestedWorld,
  sub,
  taskIn,
  tick,
} from "./support/nested.ts";

const owner = { agent: "builder", task: "t1", project: "p1" };

const raise = (w: World, id: string, budgetUsd: number) =>
  w.revise.execute(
    new ReviseRunCommand(owner, id, { reason: "more", budgetUsd }),
  );

const budgetOf = (w: World, id: string) => w.runs.get(id)?.budgetUsd ?? 0;

/** What the refusal says, as one text. */
const said = async (answer: ReturnType<typeof raise>) =>
  JSON.stringify(await answer);

/** `p`, then the nested run `n` and the task `q` side by side. */
const beside = (budget: number) => ({
  start: "p",
  nodes: [
    step("p"),
    sub("n", "SHAPE", { budget_usd: 1 }),
    step("q", { budget_usd: 2 }),
    endStep("done"),
  ],
  edges: [edge("p", "n"), edge("p", "q"), edge("n", "done"), edge("q", "done")],
  limits: { budget_usd: budget },
});

/** A run of $4 with a nested run in a nested run. */
async function twoLevels() {
  const w = runWorld();
  w.ownerTasks.put({ leftUsd: 20 });
  w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
  const level = (shape: string) => ({
    start: "n",
    nodes: [sub("n", shape), endStep("done")],
    edges: [edge("n", "done")],
  });
  const leaf = defined(w, "leaf-flow");
  const middle = defined(w, "middle-flow", level(leaf));
  const top = await startIn(w, {
    ...level(middle),
    limits: { budget_usd: 4 },
  });
  await tick(w, 3);
  const mid = childOf(w, top).id;
  return { w, top, mid, low: childOf(w, mid).id };
}

describe("the money of a nested run", () => {
  it("is raised up to what the run above has, and no further", async () => {
    const { w, top } = await nestedWorld(
      undefined,
      {},
      {
        limits: { budget_usd: 4 },
      },
    );
    await tick(w, 2);
    const child = childOf(w, top).id;

    const over = await said(raise(w, child, 5));

    expect(over).toContain("refused");
    expect(over).toContain(`\`${top}\``);
    expect(over).toContain("$1.00");
    expect(budgetOf(w, child)).toBe(3.6);
    expect(await raise(w, child, 4)).toMatchObject({ kind: "revised" });
  });

  it("leaves what other open steps were promised", async () => {
    const { w, top } = await nestedWorld(undefined, {}, beside(4));
    await tick(w);
    finish(w, top, "p");
    await tick(w, 2);
    const child = childOf(w, top).id;

    const over = await said(raise(w, child, 3));

    expect(over).toContain("refused");
    expect(over).toContain("$1.00");
    expect(await raise(w, child, 2)).toMatchObject({ kind: "revised" });
  });

  it("names the outermost run that lacks money, to be raised first", async () => {
    const { w, top, mid, low } = await twoLevels();

    const over = await said(raise(w, low, 6));

    expect(over).toContain(`\`${top}\``);
    expect(over).not.toContain(`\`${mid}\``);
    expect(over).toContain("$2.00");
    for (const id of [top, mid, low]) {
      expect(await raise(w, id, 6)).toMatchObject({ kind: "revised" });
    }
  });

  it("names the run between when only that one lacks money", async () => {
    const { w, mid, low } = await twoLevels();

    const over = await said(raise(w, low, 4));

    expect(over).toContain(`\`${mid}\``);
    expect(over).toContain("$0.40");
  });

  it("reaches a run that ran out only as far as the raised run has it", async () => {
    // `s`, then `b` and `c` side by side; `d` after `b`.
    const { w, top } = await nestedWorld(
      {
        start: "s",
        nodes: [step("s"), step("b"), step("c"), step("d"), endStep("done")],
        edges: [
          edge("s", "b"),
          edge("s", "c"),
          edge("b", "d"),
          edge("d", "done"),
          edge("c", "done"),
        ],
      },
      {},
      beside(4),
    );
    await tick(w);
    finish(w, top, "p");
    await tick(w, 2);
    const child = childOf(w, top).id;
    finish(w, child, "s");
    await tick(w, 2);
    // The nested run uses up its dollar, and the step beside it far more.
    w.nodeTasks.set(taskIn(w, child, "b"), { costUsd: 1 });
    finish(w, child, "b");
    w.nodeTasks.set(taskIn(w, top, "q"), { costUsd: 4.5 });
    finish(w, top, "q");
    await tick(w, 2);
    expect(attemptOf(w, child, "d").reason).toBe(
      "the budget of the run is used up",
    );

    expect(await raise(w, top, 6)).toMatchObject({ kind: "revised" });

    // $6, of which $4.50 and $1 are spent.
    expect(budgetOf(w, child)).toBeCloseTo(1.5);
  });
});
