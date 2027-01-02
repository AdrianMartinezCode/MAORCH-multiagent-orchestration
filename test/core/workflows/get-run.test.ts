import { describe, expect, it } from "vitest";
import { DecideNodeCommand } from "../../../src/features/workflows/commands/decide-node/decide-node.command.ts";
import { RunNotFoundError } from "../../../src/features/workflows/domain/errors/run-not-found.error.ts";
import { GetRunQuery } from "../../../src/features/workflows/queries/get-run/get-run.query.ts";
import { runWorld } from "./support/engine-fakes.ts";
import {
  advance,
  done,
  edge,
  endStep,
  startIn,
  step,
  taskOf,
  type World,
} from "./support/engine-run.ts";
import { nestedWorld, tick } from "./support/nested.ts";

const LONG = "x".repeat(15_000);

const graph = {
  nodes: [
    step("a", { outputs: [{ name: "text", type: "text" }] }),
    {
      ...endStep("done"),
      outputs: [{ name: "text", node: "a", output: "text" }],
    },
  ],
  edges: [edge("a", "done")],
};

async function finished(w: World) {
  const id = await startIn(w, graph);
  await advance(w);
  w.nodeTasks.set("task-1", { costUsd: 0.5 });
  w.clock.pass(3);
  done(w, "a", "done", { text: LONG });
  await advance(w);
  return id;
}

const get = (w: World, id: string, by = "human", task?: string) =>
  w.getRun.execute(new GetRunQuery(id, by, task));

describe("get-run", () => {
  it("gives the whole record of a run, cutting nothing", async () => {
    const w = runWorld();
    const id = await finished(w);

    const record = get(w, id);

    expect(record).toMatchObject({
      id,
      workflow: "review-loop",
      status: "ended",
      result: "success",
      made: "drawn",
      owner: { agent: "builder", task: "t1" },
      startedAt: "2027-01-01T00:00:00.000Z",
      endedAt: "2027-01-01T00:03:00.000Z",
      spentUsd: 0.5,
      now: [],
      nested: [],
      loops: [],
      ends: [
        {
          end: "done",
          result: "success",
          outputs: [{ name: "text", value: LONG }],
        },
      ],
    });
    expect(record.revisions).toMatchObject([
      { revision: 0, by: "builder", why: "start", parameters: {} },
    ]);
    expect(record.revisions[0]?.graph.nodes.map((n) => n.id)).toEqual([
      "a",
      "done",
    ]);
    expect(record.attempts).toMatchObject([
      {
        step: "a",
        execution: 1,
        try: 1,
        state: "ended",
        by: { kind: "task", id: "task-1" },
        outcome: "done",
        outputs: { text: LONG },
        costUsd: 0.5,
        startedAt: "2027-01-01T00:00:00.000Z",
        endedAt: "2027-01-01T00:03:00.000Z",
      },
    ]);
    expect(record.executions).toMatchObject([
      { node: "a", outcome: "done", took: [{ to: "done", on: "done" }] },
    ]);
  });

  it("says what waits for whom and why, and who decided", async () => {
    const w = runWorld();
    const id = await startIn(w);
    await advance(w);
    w.nodeTasks.set(taskOf(w, "a"), { state: "canceled" });
    await advance(w);

    expect(get(w, id).now).toEqual([
      {
        step: "a",
        execution: 1,
        try: 1,
        state: "held",
        for: "owner",
        who: "builder",
        reason: "its task was canceled",
      },
    ]);

    w.decide.execute(
      new DecideNodeCommand("human", id, "a", { kind: "end" }, {}),
    );
    await advance(w);

    expect(get(w, id).attempts).toMatchObject([
      { state: "ended", reason: "the human decided: end" },
    ]);
  });

  it("gives what a running step costs by now", async () => {
    const w = runWorld();
    const id = await startIn(w);
    await advance(w);
    w.nodeTasks.set("task-1", { costUsd: 0.75 });

    expect(get(w, id).attempts).toMatchObject([
      { state: "running", costUsd: 0.75 },
    ]);
    expect(get(w, id).spentUsd).toBe(0.75);
  });

  it("counts the loops that were taken", async () => {
    const w = runWorld();
    const id = await startIn(w, {
      nodes: [step("a", { outcomes: ["again", "done"] }), endStep("done")],
      edges: [
        edge("a", "a", "again", { max_times: 3 }),
        edge("a", "done"),
        edge("a", "done", "exhausted"),
      ],
    });
    await advance(w);
    done(w, "a", "again");
    await advance(w);

    expect(get(w, id).loops).toEqual([
      { from: "a", to: "a", on: "again", times: 1 },
    ]);
    expect(get(w, id).attempts).toMatchObject([
      { execution: 1, outcome: "again" },
      { execution: 2, state: "running" },
    ]);
  });

  it("names the nested runs and the step of each", async () => {
    const { w, top } = await nestedWorld();
    await tick(w, 2);

    const record = get(w, top);

    expect(record.nested).toMatchObject([
      {
        workflow: "inner-flow",
        status: "open",
        parent: { run: top, step: "n", execution: 1, try: 1 },
      },
    ]);
    const [child] = record.nested;
    expect(get(w, child?.id ?? "").parent?.run).toBe(top);
  });

  it("does not exist for those who are not at or above its task", async () => {
    const w = runWorld();
    w.ownerTasks.put({ requesters: ["lead", "external:desktop"] });
    const id = await startIn(w);

    for (const [by, task] of [
      ["human", undefined],
      ["builder", "t1"],
      ["lead", "t0"],
      ["external:desktop", undefined],
    ] as const) {
      expect(get(w, id, by, task).id).toBe(id);
    }
    for (const [by, task] of [
      ["builder", "t2"],
      ["reviewer", "t1"],
      ["external:other", undefined],
    ] as const) {
      expect(() => get(w, id, by, task)).toThrow(RunNotFoundError);
    }
    expect(() => get(w, "none")).toThrow(RunNotFoundError);
  });
});
