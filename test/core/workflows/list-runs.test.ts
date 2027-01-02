import { describe, expect, it } from "vitest";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import { ListRunsQuery } from "../../../src/features/workflows/queries/list-runs/list-runs.query.ts";
import { runWorld } from "./support/engine-fakes.ts";
import {
  advance,
  done,
  edge,
  endStep,
  run,
  startIn,
  step,
  type World,
} from "./support/engine-run.ts";
import { nestedWorld, tick } from "./support/nested.ts";
import { content } from "./support/shape-use-cases.ts";

const two = {
  nodes: [step("a"), step("b"), endStep("done")],
  edges: [edge("a", "b"), edge("b", "done")],
};

/** A run of the subtask `t2`, which `builder` created below `t1`. */
async function startBelow(w: World, task = "t2", topTask = "t1") {
  w.ownerTasks.put({
    id: task,
    topTask,
    thread: `th-${task}`,
    requesters: ["builder", "human"],
  });
  const answer = await w.start.execute(
    new StartRunCommand(
      { agent: "builder", task, project: "p1" },
      { kind: "drawn", content: content({ name: `flow-${task}` }) },
    ),
  );
  if (answer.kind !== "started") throw new Error(JSON.stringify(answer));
  return answer.run.id;
}

describe("list-runs", () => {
  it("gives what a run is, who owns it, its money and what runs", async () => {
    const w = runWorld();
    const id = await startIn(w, two);
    await advance(w);
    w.nodeTasks.set("task-1", { costUsd: 0.25 });

    const list = w.listRuns.execute(new ListRunsQuery("human", "all"));

    expect(list).toEqual({
      more: 0,
      runs: [
        {
          id,
          workflow: "review-loop",
          status: "open",
          owner: { agent: "builder", task: "t1" },
          shape: { id: "id-1", version: 1 },
          made: "drawn",
          startedAt: "2027-01-01T00:00:00.000Z",
          spentUsd: 0.25,
          now: [
            {
              step: "a",
              execution: 1,
              try: 1,
              state: "running",
              for: "agent",
              who: "builder",
            },
          ],
        },
      ],
    });
  });

  it("gives the newest first, up to the limit, and how many more", async () => {
    const w = runWorld();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      ids.push(await startIn(w));
      w.clock.pass(1);
    }

    const list = w.listRuns.execute(
      new ListRunsQuery("human", { task: "t1" }, 2),
    );

    expect(list.runs.map((r) => r.id)).toEqual([ids[2], ids[1]]);
    expect(list.more).toBe(1);
  });

  /** Three runs, oldest first: of `sh`, adapted from it, and of another. */
  async function ofShapes(w: World) {
    const own = await startIn(w);
    const stored = w.runs.get(own);
    const [graph] = w.runs.graphs(own);
    if (!stored || !graph) throw new Error("no run");
    const copy = (id: string, extra: Partial<typeof stored>) => {
      w.clock.pass(1);
      w.runs.open(
        {
          ...stored,
          startedAt: new Date(w.clock.now()).toISOString(),
          ...extra,
          id,
        },
        { ...graph, runId: id },
      );
    };
    const shape = { id: stored.shape.id, version: 2 };
    copy("later", { shape });
    copy("adapted", {
      shape: { id: "draft", version: 1 },
      made: "adapted",
      madeFrom: shape,
    });
    copy("other", { shape: { id: "else", version: 1 } });
    return { own, shape: stored.shape.id };
  }

  const page = (
    w: World,
    filter: { shape?: string; before?: string },
    limit = 20,
    of: "all" | { task: string } = "all",
  ) =>
    w.listRuns.execute(
      new ListRunsQuery("human", of, limit, undefined, filter),
    );

  it("gives the runs of every version of a shape and the adapted ones", async () => {
    const w = runWorld();
    const { own, shape } = await ofShapes(w);

    const list = page(w, { shape });

    expect(list.runs.map((r) => [r.id, r.shape, r.made, r.madeFrom])).toEqual([
      [
        "adapted",
        { id: "draft", version: 1 },
        "adapted",
        { id: shape, version: 2 },
      ],
      ["later", { id: shape, version: 2 }, "drawn", undefined],
      [own, { id: shape, version: 1 }, "drawn", undefined],
    ]);
  });

  it("pages by the last run shown, which a new run does not shift", async () => {
    const w = runWorld();
    const { own, shape } = await ofShapes(w);

    const first = page(w, { shape }, 1);
    w.clock.pass(1);
    await startIn(w);
    const rest = page(w, { shape, before: "adapted" }, 1, { task: "t1" });

    expect(first.runs.map((r) => r.id)).toEqual(["adapted"]);
    expect(rest.runs.map((r) => r.id)).toEqual(["later"]);
    expect(rest.more).toBe(1);
    expect(page(w, { before: own }).runs).toEqual([]);
  });

  it("refuses a `before` that is no run, as a wrong request", () => {
    const w = runWorld();

    expect(() => page(w, { before: "nope" })).toThrow(
      expect.objectContaining({
        kind: "invalid",
        message: expect.stringContaining("nope"),
      }),
    );
  });

  it("gives the runs of the whole tree that a task is in", async () => {
    const w = runWorld();
    const top = await startIn(w);
    w.clock.pass(1);
    const below = await startBelow(w);
    await startBelow(w, "t9", "t9");

    const of = (filter: { tree: string } | { task: string }) =>
      w.listRuns
        .execute(new ListRunsQuery("human", filter))
        .runs.map((r) => r.id);

    expect(of({ tree: "t2" })).toEqual([below, top]);
    expect(of({ task: "t2" })).toEqual([below]);
  });

  it("names the step that a nested run carries out, and what waits", async () => {
    const { w, top } = await nestedWorld();
    await tick(w, 2);

    const [child, parent] = w.listRuns.execute(
      new ListRunsQuery("human", "all"),
    ).runs;

    expect(child?.parent).toEqual({
      run: top,
      step: "n",
      execution: 1,
      try: 1,
    });
    expect(parent?.now).toMatchObject([{ for: "run", who: child?.id }]);
  });

  it("says that a step of the owner waits for it", async () => {
    const w = runWorld();
    await startIn(w, {
      nodes: [step("a", { agent: "$owner" }), endStep("done")],
      edges: [edge("a", "done")],
    });
    await advance(w);

    const [entry] = w.listRuns.execute(new ListRunsQuery("human", "all")).runs;

    expect(entry?.now).toMatchObject([{ for: "owner", who: "builder" }]);
  });

  it("has the result and the end of a run that is over", async () => {
    const w = runWorld();
    await startIn(w);
    await advance(w);
    w.clock.pass(2);
    done(w, "a");
    await advance(w);

    const [entry] = w.listRuns.execute(new ListRunsQuery("human", "all")).runs;

    expect(run(w).status).toBe("ended");
    expect(entry).toMatchObject({
      status: "ended",
      result: "success",
      endedAt: "2027-01-01T00:02:00.000Z",
      now: [],
    });
  });

  it("shows an agent the runs of its task and of those below", async () => {
    const w = runWorld();
    const top = await startIn(w);
    w.clock.pass(1);
    const below = await startBelow(w);
    const seen = (by: string, task?: string) =>
      w.listRuns
        .execute(new ListRunsQuery(by, "all", 20, task))
        .runs.map((r) => r.id);

    // It created `t2`, so it is above it, whatever task it looks from.
    expect(seen("builder", "t1")).toEqual([below, top]);
    expect(seen("builder", "other")).toEqual([below]);
    expect(seen("reviewer", "t1")).toEqual([]);
    expect(seen("external:desktop")).toEqual([]);
    expect(
      w.listRuns.execute(new ListRunsQuery("reviewer", "all", 1, "t1")).more,
    ).toBe(0);
  });
});
