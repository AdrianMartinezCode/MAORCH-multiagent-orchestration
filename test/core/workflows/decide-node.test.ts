import { describe, expect, it } from "vitest";
import { DecideNodeCommand } from "../../../src/features/workflows/commands/decide-node/decide-node.command.ts";
import {
  advance,
  attempts,
  attemptsOf,
  edge,
  endStep,
  run,
  started,
  step,
  taskOf,
  toOwner,
  type World,
} from "./support/engine-run.ts";

const owner = { agent: "builder", task: "t1" };

const one = {
  nodes: [step("a", { retry: 0 }), endStep("done")],
  edges: [edge("a", "done")],
};

type Args = ConstructorParameters<typeof DecideNodeCommand>;

const decide = async (
  w: World,
  decision: Args[3],
  { node = "a", by = owner as Args[0], options = undefined as Args[4] } = {},
) =>
  w.decide.execute(
    new DecideNodeCommand(by, run(w).id, node, decision, options),
  );

const take = { kind: "take", on: "done" } as const;
const again = { kind: "again" } as const;

const words = (answer: Awaited<ReturnType<typeof decide>>) =>
  answer.kind === "refused" ? answer.problems.join("\n") : "";

async function going(graph: Record<string, unknown> = one) {
  const w = await started(graph);
  await advance(w);
  return w;
}

/** A run whose node `a` is held, since its task failed. */
async function held() {
  const w = await going();
  w.nodeTasks.set("task-1", { state: "failed", error: "boom" });
  await advance(w);
  return w;
}

describe("decide-node", () => {
  it.each([
    ["the owner takes an outcome", take, owner],
    ["a human takes an outcome", take, "human" as const],
    ["the owner skips", { kind: "skip" } as const, owner],
  ])("ends the held attempt when %s", async (_, decision, by) => {
    const w = await held();
    expect((await decide(w, decision, { by })).kind).toBe("decided");
    expect(attempts(w)).toMatchObject([{ state: "ended" }]);
  });

  it("runs the node again at the next advance", async () => {
    const w = await held();
    expect((await decide(w, again)).kind).toBe("decided");
    await advance(w);
    expect(attempts(w)).toMatchObject([
      { state: "ended" },
      { state: "running", by: { kind: "task", id: "task-2" } },
    ]);
  });

  it("ends the run on `end`, cancelling the other tasks", async () => {
    const w = await going({
      nodes: [
        step("s", { retry: 0 }),
        step("a", { retry: 0 }),
        step("b"),
        endStep("done"),
      ],
      start: "s",
      edges: [
        edge("s", "a"),
        edge("s", "b"),
        edge("a", "done"),
        edge("b", "done"),
      ],
    });
    w.nodeTasks.set("task-1", { state: "failed", error: "boom" });
    await advance(w);
    await decide(w, take, { node: "s" });
    await advance(w);
    w.nodeTasks.set(taskOf(w, "a"), { state: "failed", error: "boom" });
    await advance(w);
    const other = taskOf(w, "b");
    const before = toOwner(w).length;
    expect((await decide(w, { kind: "end" })).kind).toBe("decided");
    await advance(w);
    expect(attemptsOf(w, "b")).toMatchObject([{ state: "ended" }]);
    expect(w.nodeTasks.canceled.map((c) => c.taskId)).toContain(other);
    expect(run(w)).toMatchObject({ status: "ended", result: "stopped" });
    expect(toOwner(w)).toHaveLength(before + 1);
  });

  it.each([
    ["a running node", {}],
    ["an unknown node", { node: "nope" }],
    ["another agent", { by: { agent: "reviewer", task: "t1" } }],
    ["an item", { options: { item: 0 } }],
  ])("refuses %s in words", async (_, how) => {
    const w = await going();
    const answer = await decide(w, again, how);
    expect(answer.kind).toBe("refused");
    expect(words(answer).length).toBeGreaterThan(10);
  });

  it("refuses an ended node and an ended run", async () => {
    const w = await held();
    await decide(w, take);
    expect((await decide(w, take)).kind).toBe("refused");
    await advance(w);
    expect(run(w).status).toBe("ended");
    expect((await decide(w, again)).kind).toBe("refused");
  });

  it("refuses an outcome the node does not have", async () => {
    const w = await held();
    const answer = await decide(w, { kind: "take", on: "nonsense" });
    expect(answer.kind).toBe("refused");
    expect(attempts(w)).toMatchObject([{ state: "held" }]);
  });

  it("points a node that asks to reply_task until it is canceled", async () => {
    const w = await going();
    w.nodeTasks.set("task-1", {
      state: "input-required",
      question: "Which one?",
    });
    await advance(w);
    expect(words(await decide(w, take))).toContain("reply_task");
    w.nodeTasks.set("task-1", { state: "canceled" });
    await advance(w);
    expect((await decide(w, take)).kind).toBe("decided");
  });

  it("creates the task of an approved node the gate asks about", async () => {
    const w = await started(one);
    const gate = (rule: string) =>
      w.nodeTasks.answers.set("builder", {
        decision: "ask",
        reason: "not so",
        rule,
        draft: { to: "builder" },
      } as never);
    gate("r1");
    await advance(w);
    expect(await decide(w, again)).toEqual({
      kind: "needs-approval",
      rule: "r1",
      reason: "not so",
    });
    const approved = await decide(w, again, { options: { approved: true } });
    expect(approved.kind).toBe("decided");
    await advance(w);
    await advance(w);
    expect(w.nodeTasks.created).toHaveLength(1);
  });

  it("holds an approved node again on another rule", async () => {
    const w = await started(one);
    const gate = (rule: string) =>
      w.nodeTasks.answers.set("builder", {
        decision: "ask",
        reason: "not so",
        rule,
      });
    gate("r1");
    await advance(w);
    await decide(w, again, { options: { approved: true } });
    gate("r2");
    await advance(w);
    expect(attempts(w).at(-1)).toMatchObject({ state: "held" });
    expect(w.nodeTasks.created).toEqual([]);
  });
});
