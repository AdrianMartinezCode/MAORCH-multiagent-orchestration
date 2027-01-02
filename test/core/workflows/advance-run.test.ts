import { describe, expect, it } from "vitest";
import {
  advance,
  attempts,
  attemptsOf,
  done,
  edge,
  endStep,
  run,
  started as startedRun,
  step,
  taskOf,
  toOwner,
  type World,
} from "./support/engine-run.ts";

/** A run whose owner is at work, so that nothing reminds it. */
async function started(graph: Record<string, unknown> = {}) {
  const w = await startedRun(graph);
  w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
  return w;
}

const one = (extra: Record<string, unknown> = {}) => ({
  nodes: [step("a", extra), endStep("done")],
  edges: [edge("a", "done")],
});

const chain = {
  nodes: [step("a"), step("b"), endStep("done")],
  edges: [edge("a", "b"), edge("b", "done")],
};

const withFailedEnd = (extra: Record<string, unknown> = {}) => ({
  nodes: [step("a", extra), endStep("done"), endStep("broke", "failed")],
  edges: [edge("a", "done"), edge("a", "broke", "error")],
});

/** A run of `graph`, advanced once. */
async function going(graph: Record<string, unknown> = one()) {
  const w = await started(graph);
  await advance(w);
  return w;
}

/** Ends the task of `node` as failed, and advances. */
async function fail(w: World, node = "a", extra: { spent?: boolean } = {}) {
  w.nodeTasks.set(taskOf(w, node), {
    state: "failed",
    error: "boom",
    ...extra,
  });
  await advance(w);
}

const quietTask = (w: World, extra: Record<string, unknown> = {}) =>
  w.ownerThreads.states.set("task:task-1", {
    quiet: true,
    openSubtasks: false,
    ...extra,
  });

const inTask = (w: World) =>
  w.ownerThreads.sent.filter((m) => m.thread === "task:task-1");

describe("advance-run: agent nodes", () => {
  it("creates one task for a due node and runs its attempt", async () => {
    const w = await going();
    await advance(w);
    expect(w.nodeTasks.created).toHaveLength(1);
    expect(w.nodeTasks.asked.at(-1)).toMatchObject({
      owner: "builder",
      ownerTask: "t1",
      to: "builder",
    });
    expect(w.nodeTasks.asked.at(-1)?.input).toContain("Workflow: review-loop");
    expect(attempts(w)).toMatchObject([
      { node: "a", state: "running", by: { kind: "task", id: "task-1" } },
    ]);
    expect(w.nodeTasks.announced).toEqual(["create task-1"]);
  });

  it("runs a chain to its end, reports once and keeps the costs", async () => {
    const w = await going(chain);
    w.nodeTasks.set("task-1", { costUsd: 0.2 });
    done(w, "a");
    await advance(w);
    w.nodeTasks.set("task-2", { costUsd: 0.3 });
    done(w, "b");
    await advance(w);
    await advance(w);
    expect(run(w)).toMatchObject({ status: "ended", result: "success" });
    expect(toOwner(w)).toHaveLength(1);
    expect(toOwner(w)[0]?.to).toBe("builder");
    expect(attempts(w).map((a) => a.costUsd)).toEqual([0.2, 0.3]);
  });

  it("counts a stored outcome of a task that failed afterwards", async () => {
    const w = await going();
    done(w, "a");
    w.nodeTasks.set("task-1", { state: "failed" });
    await advance(w);
    expect(run(w)).toMatchObject({ status: "ended", result: "success" });
    expect(w.nodeTasks.created).toHaveLength(1);
  });

  it("tries a failed task again once, then takes the error edge", async () => {
    const w = await going(withFailedEnd());
    await fail(w);
    expect(attempts(w)).toMatchObject([
      { try: 1, state: "ended" },
      { try: 2, state: "running" },
    ]);
    await fail(w);
    expect(w.nodeTasks.created).toHaveLength(2);
    expect(run(w)).toMatchObject({ status: "ended", result: "failed" });
  });

  it("holds a node that failed its tries and has no error edge", async () => {
    const w = await going(one({ retry: 0 }));
    await fail(w);
    expect(attempts(w)).toMatchObject([{ state: "held" }]);
    expect(run(w).status).toBe("open");
    expect(toOwner(w)).toHaveLength(1);
  });

  it("does not try again a task whose budget was spent", async () => {
    const w = await going(withFailedEnd());
    await fail(w, "a", { spent: true });
    expect(w.nodeTasks.created).toHaveLength(1);
    expect(run(w).result).toBe("failed");
  });

  it("holds the attempt of a canceled task and tells the owner once", async () => {
    const w = await going();
    w.nodeTasks.set("task-1", { state: "canceled" });
    await advance(w);
    await advance(w);
    expect(attempts(w)).toMatchObject([{ state: "held" }]);
    expect(w.nodeTasks.created).toHaveLength(1);
    expect(toOwner(w)).toHaveLength(1);
  });

  it("sends each question of a task to the owner once", async () => {
    const w = await going();
    const ask = (question: string) =>
      w.nodeTasks.set("task-1", { state: "input-required", question });
    ask("Which branch?");
    await advance(w);
    await advance(w);
    expect(toOwner(w)).toHaveLength(1);
    expect(toOwner(w)[0]?.body).toContain("Which branch?");
    expect(attempts(w)).toMatchObject([{ state: "running" }]);
    expect(run(w).state.executions[0]).toMatchObject({
      state: "held",
      heldFor: "answer",
    });
    w.nodeTasks.set("task-1", { state: "working" });
    await advance(w);
    expect(run(w).state.executions[0]?.state).toBe("running");
    ask("Which file?");
    await advance(w);
    expect(toOwner(w)).toHaveLength(2);
    expect(toOwner(w)[1]?.body).toContain("Which file?");
  });

  it("reminds a quiet task once, then gives the node to the owner", async () => {
    const w = await going();
    quietTask(w);
    await advance(w);
    expect(inTask(w)).toHaveLength(1);
    expect(attempts(w)).toMatchObject([{ state: "running", reminded: true }]);
    w.ownerThreads.words.set("task:task-1 builder", "I am stuck on tests");
    await advance(w);
    await advance(w);
    expect(inTask(w)).toHaveLength(1);
    expect(attempts(w)).toMatchObject([{ state: "held" }]);
    expect(toOwner(w)).toHaveLength(1);
    expect(toOwner(w)[0]?.body).toContain("I am stuck on tests");
    expect(w.nodeTasks.canceled.map((c) => c.taskId)).toEqual(["task-1"]);
  });

  it.each([
    ["is held elsewhere", {}, { heldElsewhere: true }],
    ["has open subtasks", { openSubtasks: true }, {}],
    ["waits on a human", { waitsOnHuman: true }, {}],
  ])("does not remind a task that %s", async (_, thread, task) => {
    const w = await going();
    quietTask(w, thread);
    w.nodeTasks.set("task-1", task);
    await advance(w);
    await advance(w);
    expect(w.ownerThreads.sent).toEqual([]);
    expect(attempts(w)).toMatchObject([{ state: "running" }]);
  });

  it("cancels a task past its timeout and tries it again", async () => {
    const w = await going(one({ timeout: 10 }));
    w.clock.pass(11);
    await advance(w);
    expect(w.nodeTasks.canceled.map((c) => c.taskId)).toEqual(["task-1"]);
    await advance(w);
    expect(attempts(w)).toMatchObject([
      { try: 1, state: "ended" },
      { try: 2, state: "running" },
    ]);
  });

  it.each([
    [
      "an answer",
      (w: World) => w.nodeTasks.set("task-1", { state: "input-required" }),
      (w: World) => w.nodeTasks.set("task-1", { state: "working" }),
    ],
    [
      "a human",
      (w: World) => quietTask(w, { quiet: false, waitsOnHuman: true }),
      (w: World) => quietTask(w, { quiet: false }),
    ],
  ])("restarts the timeout after a wait for %s", async (_, wait, resume) => {
    const w = await going(one({ timeout: 10 }));
    wait(w);
    await advance(w);
    w.clock.pass(30);
    await advance(w);
    resume(w);
    await advance(w);
    w.clock.pass(9);
    await advance(w);
    expect(w.nodeTasks.canceled).toEqual([]);
    w.clock.pass(2);
    await advance(w);
    expect(w.nodeTasks.canceled.map((c) => c.taskId)).toEqual(["task-1"]);
  });
});

describe("advance-run: gate, taint and other nodes", () => {
  it.each([
    ["stops it without an outcome", { quiet: true }],
    ["passes its question on", { quiet: false }],
  ])("taints the owner when the engine %s", async (_, thread) => {
    const w = await going(one());
    const asks = thread.quiet
      ? {}
      : { state: "input-required" as const, question: "Which one?" };
    w.nodeTasks.set("task-1", { tainted: true, ...asks });
    quietTask(w, thread);
    await advance(w);
    await advance(w);
    expect(w.nodeTasks.tainted).toContain("t1");
  });

  it("leaves the attempt waiting with the reason of a `wait`", async () => {
    const w = await started(one());
    w.nodeTasks.answers.set("builder", {
      decision: "wait",
      reason: "too many open tasks",
    });
    await advance(w);
    expect(attempts(w)).toMatchObject([
      { state: "waiting", reason: "too many open tasks" },
    ]);
    expect(w.nodeTasks.created).toEqual([]);
  });

  it.each(["ask", "never"] as const)(
    "holds the attempt on `%s` and tells the owner once",
    async (decision) => {
      const w = await started(one());
      w.nodeTasks.answers.set("builder", { decision, reason: "not so" });
      await advance(w);
      await advance(w);
      expect(attempts(w)).toMatchObject([{ state: "held" }]);
      expect(toOwner(w)).toHaveLength(1);
      expect(w.nodeTasks.created).toEqual([]);
    },
  );

  it("holds a node with `for_each` as not built yet", async () => {
    const list = step("a", { outputs: [{ name: "parts", type: "list" }] });
    const node = step("b", {
      for_each: { over: { node: "a", output: "parts" } },
    });
    const w = await going({
      ...one(),
      nodes: [list, node, endStep("done")],
      edges: [edge("a", "b"), edge("b", "done")],
    });
    done(w, "a", "done", { parts: ["x"] });
    await advance(w);
    expect(attemptsOf(w, "b")).toMatchObject([{ state: "held" }]);
    expect(attemptsOf(w, "b")[0]?.reason).toContain("not built yet");
  });

  it("taints the tasks of a tainted owner", async () => {
    const w = await started(one());
    w.ownerTasks.put({ tainted: true });
    await advance(w);
    expect(w.nodeTasks.created).toMatchObject([{ tainted: true }]);
  });

  it("taints the owner's task when a tainted task ends", async () => {
    const w = await going();
    w.nodeTasks.set("task-1", { tainted: true });
    done(w, "a");
    await advance(w);
    expect(w.nodeTasks.tainted).toEqual(["t1"]);
  });
});

describe("advance-run: the end of a run", () => {
  it("cancels the run and its tasks when the owner's task ended", async () => {
    const w = await going();
    w.ownerTasks.put({ state: "completed" });
    await advance(w);
    expect(run(w).status).toBe("canceled");
    expect(w.nodeTasks.canceled.map((c) => c.taskId)).toEqual(["task-1"]);
  });

  it.each([
    [
      "the budget is used up",
      {},
      (w: World) => w.ownerTasks.put({ leftUsd: 0.04 }),
    ],
    [
      "its hours passed",
      { limits: { hours: 1 } },
      (w: World) => w.clock.pass(61),
    ],
  ])("starts nothing new and stops when %s", async (_, extra, spend) => {
    const w = await started({ ...one(), ...extra });
    spend(w);
    await advance(w);
    await advance(w);
    expect(w.nodeTasks.created).toEqual([]);
    expect(toOwner(w).length).toBe(1);
    expect(run(w)).toMatchObject({ status: "ended", result: "stopped" });
  });

  it("tells once, and stays open, when the budget ends while a task runs", async () => {
    const w = await going({
      nodes: [step("a"), step("b"), step("c"), endStep("done")],
      edges: [
        edge("a", "b"),
        edge("a", "c"),
        edge("b", "done"),
        edge("c", "done"),
      ],
    });
    done(w, "a");
    w.nodeTasks.answers.set("builder", { decision: "wait", reason: "full" });
    await advance(w);
    w.nodeTasks.answers.clear();
    w.ownerTasks.put({ leftUsd: 0.04 });
    await advance(w);
    await advance(w);
    expect(w.nodeTasks.created).toHaveLength(1);
    expect(toOwner(w)).toHaveLength(1);
  });

  it("ends a run it gives up on as stopped and tells the owner", async () => {
    const w = await going();
    await advance(w, true);
    expect(run(w)).toMatchObject({ status: "ended", result: "stopped" });
    expect(toOwner(w)).toHaveLength(1);
  });
});

describe("advance-run: graphs", () => {
  const fork = (join: "all" | "some") => ({
    nodes: [
      step("a"),
      step("b"),
      step("c"),
      step("d", { join }),
      endStep("done"),
    ],
    edges: [
      edge("a", "b"),
      edge("a", "c"),
      edge("b", "d"),
      edge("c", "d"),
      edge("d", "done"),
    ],
  });

  it("starts a `join: all` after both branches of a fork", async () => {
    const w = await going(fork("all"));
    done(w, "a");
    await advance(w);
    expect(w.nodeTasks.created).toHaveLength(3);
    done(w, "b");
    await advance(w);
    expect(attemptsOf(w, "d")).toEqual([]);
    done(w, "c");
    await advance(w);
    expect(attemptsOf(w, "d")).toHaveLength(1);
  });

  it("starts a `join: some` once no branch can still reach it", async () => {
    const w = await going(fork("some"));
    done(w, "a");
    await advance(w);
    done(w, "b");
    await advance(w);
    expect(attemptsOf(w, "d")).toEqual([]);
    done(w, "c");
    await advance(w);
    expect(attemptsOf(w, "d")).toHaveLength(1);
  });

  it("tells the owner of a dropped `join: all`", async () => {
    const w = await going({
      nodes: [
        step("a"),
        step("b", { outcomes: ["pass", "fail"] }),
        step("c"),
        step("d", { join: "all" }),
        endStep("done"),
      ],
      edges: [
        edge("a", "b"),
        edge("a", "c"),
        edge("b", "d", "pass"),
        edge("b", "done", "fail"),
        edge("c", "d"),
        edge("d", "done"),
      ],
    });
    done(w, "a");
    await advance(w);
    done(w, "c");
    done(w, "b", "fail");
    await advance(w);
    await advance(w);
    expect(attemptsOf(w, "d")).toEqual([]);
    expect(toOwner(w).some((m) => /\bd\b/.test(m.body))).toBe(true);
  });

  const review = (outputs: unknown[] = [], loop = {}) => ({
    nodes: [
      step("a"),
      step("r", { outcomes: ["pass", "fail"], outputs }),
      endStep("done"),
      endStep("tired", "failed"),
      ...(outputs.length ? [endStep("stuck", "stopped")] : []),
    ],
    edges: [
      edge("a", "r"),
      edge("r", "done", "pass"),
      edge("r", "a", "fail", { max_times: 1, ...loop }),
      edge("r", "tired", "exhausted"),
      ...(outputs.length
        ? [edge("r", "stuck", "unchanged", { output: "findings" })]
        : []),
    ],
  });

  /** `a` and then `r` with `fail`, once. */
  async function round(w: World, outputs: Record<string, string[]> = {}) {
    done(w, "a");
    await advance(w);
    done(w, "r", "fail", outputs);
    await advance(w);
  }

  it("goes round a loop and takes `exhausted` when it is used up", async () => {
    const w = await going(review());
    await round(w);
    await round(w);
    expect(attemptsOf(w, "a").map((a) => a.execution)).toEqual([1, 2]);
    expect(run(w)).toMatchObject({ status: "ended", result: "failed" });
    expect(run(w).state.ends).toEqual(["tired"]);
  });

  it("takes `unchanged` when a loop brings the same findings", async () => {
    const w = await going(
      review([{ name: "findings", type: "list" }], { max_times: 3 }),
    );
    await round(w, { findings: ["x"] });
    await round(w, { findings: ["x"] });
    expect(run(w).state.ends).toEqual(["stuck"]);
    expect(run(w).result).toBe("stopped");
  });
});
