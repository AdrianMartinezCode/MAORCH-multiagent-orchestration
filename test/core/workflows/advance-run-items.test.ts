import { describe, expect, it } from "vitest";
import { DecideNodeCommand } from "../../../src/features/workflows/commands/decide-node/decide-node.command.ts";
import { FinishNodeCommand } from "../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import type { RunValues } from "../../../src/features/workflows/domain/model/run.ts";
import type { NodeTaskAsk } from "../../../src/features/workflows/ports/out/node-task.gateway.ts";
import { runWorld } from "./support/engine-fakes.ts";
import {
  advance,
  attemptsOf,
  edge,
  endStep,
  run,
  step,
  toOwner,
  type World,
} from "./support/engine-run.ts";
import { content } from "./support/shape-use-cases.ts";

const owner = { agent: "builder", task: "t1", project: "p1" };
const list = { name: "list", type: "list", description: "", required: true };
const abc = ["a1", "b2", "c3"];

const each = (
  node: Record<string, unknown> = {},
  forEach: Record<string, unknown> = {},
) => ({
  parameters: [list],
  nodes: [
    step("a", {
      for_each: { over: { parameter: "list" }, at_once: 3, ...forEach },
      ...node,
    }),
    endStep("done"),
    endStep("broke", "failed"),
  ],
  edges: [edge("a", "done"), edge("a", "broke", "error")],
});

/** A run of `graph` over `items`, advanced once. */
async function going(graph = each(), items: readonly unknown[] = abc) {
  const w = runWorld();
  // The owner is at work, so nothing reminds it.
  w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
  const answer = await w.start.execute(
    new StartRunCommand(owner, { kind: "drawn", content: content(graph) }, {
      list: items,
    } as RunValues),
  );
  if (answer.kind !== "started") throw new Error(JSON.stringify(answer));
  await advance(w);
  return w;
}

const latest = (w: World, item: number) =>
  attemptsOf(w, "a")
    .filter((a) => a.item === item)
    .at(-1);

const taskId = (w: World, item: number) => {
  const id = latest(w, item)?.by?.id;
  if (!id) throw new Error(`item ${item} has no task`);
  return id;
};

/** The agent of the item calls finish_node, its task completes; advances. */
async function doneItem(
  w: World,
  item: number,
  outcome = "done",
  outputs: RunValues = {},
) {
  const task = taskId(w, item);
  const answer = w.finishNode.execute(
    new FinishNodeCommand({ agent: "builder", task }, outcome, outputs),
  );
  if (answer.kind !== "stored") throw new Error(answer.problems.join("; "));
  w.nodeTasks.set(task, { state: "completed" });
  await advance(w);
}

async function endTask(w: World, item: number, state: "failed" | "canceled") {
  w.nodeTasks.set(taskId(w, item), { state });
  await advance(w);
}

const briefs = (w: World) =>
  w.nodeTasks.created.map((t) => (t.draft as NodeTaskAsk).input);

const node = (w: World) => run(w).state.executions.find((e) => e.node === "a");

const openTasks = (w: World) =>
  [...w.nodeTasks.states.values()].filter(
    (s) => !["completed", "failed", "canceled"].includes(s.state),
  );

const decide = async (
  w: World,
  kind: "fail" | "again",
  options?: { item: number },
) =>
  w.decide.execute(
    new DecideNodeCommand(owner, run(w).id, "a", { kind }, options),
  );

/** All three items started, and the second one's task canceled. */
async function secondHeld(forEach: Record<string, unknown> = {}) {
  const w = await going(each({}, forEach));
  await endTask(w, 1, "canceled");
  return w;
}

describe("advance-run: for_each", () => {
  it("runs one task per item, at_once at a time, and takes the worst outcome", async () => {
    const ends = [endStep("fine"), endStep("poor"), endStep("worst", "failed")];
    const graph = {
      parameters: [list],
      nodes: [
        step("a", {
          outcomes: ["good", "meh", "bad"],
          outputs: [{ name: "note", type: "text" }],
          for_each: { over: { parameter: "list" }, at_once: 2 },
        }),
        ...ends,
      ],
      edges: [
        edge("a", "fine", "good"),
        edge("a", "poor", "meh"),
        edge("a", "worst", "bad"),
      ],
    };
    const items = abc;
    const w = await going(graph, items);
    expect(attemptsOf(w, "a").map((a) => a.item)).toEqual([0, 1]);
    expect(w.nodeTasks.created).toHaveLength(2);

    await doneItem(w, 0, "good", { note: "n0" });
    expect(attemptsOf(w, "a").map((a) => a.item)).toEqual([0, 1, 2]);
    await doneItem(w, 1, "bad", { note: "n1" });
    await doneItem(w, 2, "meh", { note: "n2" });

    briefs(w).forEach((brief, i) => {
      expect(brief).toContain(`Item ${i + 1} of 3`);
    });
    expect(node(w)?.outcome).toBe("bad");
    expect(node(w)?.outputs?.results).toMatchObject(
      ["good", "bad", "meh"].map((outcome, i) => ({
        item: items[i],
        outcome,
        outputs: { note: `n${i}` },
      })),
    );
    expect(run(w)).toMatchObject({ status: "ended", result: "failed" });
    expect(openTasks(w)).toEqual([]);
  });

  it("fills `{{item}}` and its fields in the instructions", async () => {
    const instructions = "Greet {{item.name}} from {{item}}.";
    const items = [{ name: "ann" }, { name: "bob" }];
    const w = await going(each({ instructions }), items);
    expect(briefs(w)).toHaveLength(2);
    items.forEach((item, i) => {
      expect(briefs(w)[i]).toContain(`Greet ${item.name} from `);
      expect(briefs(w)[i]).not.toContain("{{item");
    });
  });

  it("ends at once with no task over an empty list", async () => {
    const w = await going(each(), []);
    expect(run(w)).toMatchObject({ status: "ended", result: "success" });
    expect(w.nodeTasks.created).toEqual([]);
  });

  it("splits the node budget over the items", async () => {
    const w = await going(each({ budget_usd: 1.5 }));
    expect(w.nodeTasks.created.map((t) => t.budgetUsd)).toEqual([
      0.5, 0.5, 0.5,
    ]);
  });

  it("fails the node when an item fails after its retries", async () => {
    const w = await going();
    await doneItem(w, 0);
    await doneItem(w, 1);
    await endTask(w, 2, "failed");
    expect(latest(w, 2)).toMatchObject({ try: 2, state: "running" });
    await endTask(w, 2, "failed");
    expect(run(w)).toMatchObject({ status: "ended", result: "failed" });
    expect(openTasks(w)).toEqual([]);
  });

  it("holds an item alone and refuses a decision that names no item", async () => {
    const w = await secondHeld();
    expect([0, 1, 2].map((i) => latest(w, i)?.state)).toEqual([
      "running",
      "held",
      "running",
    ]);
    const answer = await decide(w, "fail");
    expect(answer.kind).toBe("refused");
    expect(answer.kind === "refused" ? answer.problems.join("\n") : "").toMatch(
      /item.*\b2\b/i,
    );
  });

  it("counts a held item as failed on `fail` and goes on", async () => {
    const w = await secondHeld({ allow_failed_items: true });
    expect((await decide(w, "fail", { item: 2 })).kind).toBe("decided");
    await advance(w);
    await doneItem(w, 0);
    await doneItem(w, 2);
    expect(run(w)).toMatchObject({ status: "ended", result: "success" });
    expect(w.nodeTasks.created).toHaveLength(3);
    expect(openTasks(w)).toEqual([]);
  });

  it("runs a held item once more on `again`", async () => {
    const w = await secondHeld();
    expect((await decide(w, "again", { item: 2 })).kind).toBe("decided");
    await advance(w);
    expect(w.nodeTasks.created).toHaveLength(4);
    expect(latest(w, 1)).toMatchObject({
      state: "running",
      by: { id: "task-4" },
    });
    for (const item of [0, 1, 2]) await doneItem(w, item);
    expect(run(w)).toMatchObject({ status: "ended", result: "success" });
    expect(openTasks(w)).toEqual([]);
  });

  it("hands the items of an owner step out one at a time", async () => {
    const w = await going(each({ agent: "$owner" }));
    await advance(w);
    const finish = async (item: number) => {
      const answer = w.finishNode.execute(
        new FinishNodeCommand(owner, "done", {}, { node: "a", item }),
      );
      await advance(w);
      return answer.kind;
    };
    expect(toOwner(w)).toHaveLength(1);
    expect(await finish(2)).toBe("refused");
    for (const item of [1, 2, 3]) {
      expect(toOwner(w)).toHaveLength(item);
      expect(await finish(item)).toBe("stored");
    }
    expect(run(w)).toMatchObject({ status: "ended", result: "success" });
    expect(w.nodeTasks.created).toEqual([]);
  });

  it("tells the owner which item is held", async () => {
    const w = await secondHeld();
    const body = toOwner(w).at(-1)?.body;
    expect(body).toContain("item 2 of 3");
    expect(body).toContain("item: 2");
  });
});
