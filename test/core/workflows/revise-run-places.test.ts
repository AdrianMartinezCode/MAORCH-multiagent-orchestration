// Revising in the harder places: items that run, nested shapes and runs, no
// execution left, and money and hours used up at once.
import { describe, expect, it } from "vitest";
import { ReviseRunCommand } from "../../../src/features/workflows/commands/revise-run/revise-run.command.ts";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import type { RunRevision } from "../../../src/features/workflows/domain/model/run-request.ts";
import { runWorld } from "./support/engine-fakes.ts";
import {
  advance,
  attemptsOf,
  done,
  edge,
  endStep,
  run,
  started,
  step,
  taskOf,
  type World,
} from "./support/engine-run.ts";
import {
  attemptOf,
  childOf,
  childrenOf,
  defined,
  finish,
  nestedWorld,
  outer,
  simple,
  sub,
  taskIn,
  tick,
} from "./support/nested.ts";
import { content } from "./support/shape-use-cases.ts";

const owner = { agent: "builder", task: "t1", project: "p1" };

const revise = (
  w: World,
  id: string,
  change: Partial<RunRevision>,
  by: "human" | typeof owner = owner,
) =>
  w.revise.execute(new ReviseRunCommand(by, id, { reason: "more", ...change }));

/** `first`, then the step `z`, then the end. */
const thenZ = (first: { id: string }) => ({
  start: first.id,
  nodes: [first, step("z"), endStep("done")],
  edges: [edge(first.id, "z"), edge("z", "done")],
});

/** `s`, then `b` and `c` side by side; `d` after `b`. */
const forked = (limits: Record<string, unknown> = {}) => ({
  start: "s",
  nodes: [step("s"), step("b"), step("c"), step("d"), endStep("done")],
  edges: [
    edge("s", "b"),
    edge("s", "c"),
    edge("b", "d"),
    edge("d", "done"),
    edge("c", "done"),
  ],
  limits,
});

describe("revising while the items of a for_each run", () => {
  it("keeps their runs, and the new step follows all of them", async () => {
    const w = runWorld();
    w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
    const parameter = (name: string, type: string) => ({
      name,
      type,
      description: "",
      required: true,
    });
    const shape = defined(w, "inner-flow", {
      parameters: [parameter("target", "text")],
      ...simple(),
    });
    const each = sub("n", shape, {
      for_each: { over: { parameter: "list" }, at_once: 2 },
      with: { target: { item: true } },
    });
    const parameters = [parameter("list", "list")];
    const answer = await w.start.execute(
      new StartRunCommand(
        owner,
        {
          kind: "drawn",
          content: content({
            parameters,
            ...outer(shape),
            nodes: [each, endStep("done")],
          }),
        },
        { list: ["a1", "b2", "c3"] },
      ),
    );
    if (answer.kind !== "started") throw new Error(JSON.stringify(answer));
    const top = answer.run.id;
    await tick(w, 2);
    const before = childrenOf(w, top).map((r) => r.id);
    expect(before).toHaveLength(2);

    expect(
      await revise(w, top, { graph: { parameters, ...thenZ(each) } }),
    ).toMatchObject({ kind: "revised" });
    await tick(w);

    expect(childrenOf(w, top).map((r) => r.id)).toEqual(before);
    for (const id of before) finish(w, id);
    await tick(w, 4);
    const [, , third] = childrenOf(w, top);
    finish(w, third?.id ?? "");
    await tick(w, 4);
    expect(childrenOf(w, top)).toHaveLength(3);
    finish(w, top, "z");
    await tick(w, 2);
    expect(w.runs.get(top)).toMatchObject({ result: "success" });
  });
});

describe("revising with nested shapes and runs", () => {
  it("fixes the version of a shape that the run did not nest before", async () => {
    const w = await started();
    await advance(w);
    const shape = defined(w, "late-flow");

    const graph = thenZ(step("a"));
    const added = sub("z", shape);
    const { id } = run(w);
    expect(
      await revise(w, id, {
        graph: { ...graph, nodes: [step("a"), added, endStep("done")] },
      }),
    ).toMatchObject({ kind: "revised" });
    const first = w.shapes.get(shape);
    if (!first) throw new Error("the shape is gone");
    w.shapes.addVersion({ ...first, version: 2 });
    done(w, "a");
    await tick(w, 2);

    expect(childOf(w, id).shape).toEqual({ id: shape, version: 1 });
  });

  it("changes a nested run as its owner says", async () => {
    const { w, top } = await nestedWorld();
    await tick(w, 2);
    const child = childOf(w, top).id;

    expect(await revise(w, child, { graph: thenZ(step("a")) })).toMatchObject({
      kind: "revised",
    });
    finish(w, child);
    await tick(w, 2);
    expect(w.runs.get(child)?.status).toBe("open");
    finish(w, child, "z");
    await tick(w, 3);

    expect(w.runs.get(child)?.state.revision).toBe(1);
    expect(w.runs.get(top)).toMatchObject({ result: "success" });
  });
});

describe("adding a step when no execution is left", () => {
  const tight = (max_executions: number) => ({
    ...thenZ(step("a")),
    limits: { max_executions },
  });

  it("is refused, and taken when the human raises the limit too", async () => {
    const w = await started({
      ...simple(),
      limits: { max_executions: 1 },
    });
    await advance(w);

    const answer = await revise(w, run(w).id, { graph: tight(1) });

    expect(answer).toMatchObject({ kind: "refused" });
    expect(JSON.stringify(answer)).toContain("1 of its 1 executions");
    expect(
      await revise(w, run(w).id, { graph: tight(2) }, "human"),
    ).toMatchObject({ kind: "revised" });
    done(w, "a");
    await advance(w);
    await advance(w);
    expect(attemptsOf(w, "z")).toMatchObject([{ state: "running" }]);
    expect(taskOf(w, "z")).toBeDefined();
  });
});

describe("a run out of money and out of hours at once", () => {
  const spent = { budget_usd: 1, hours: 1 };
  const more = { budget_usd: 4, hours: 5 };

  /** `b` cost $2, `c` still runs, `d` waits, and the hour is over. */
  async function usedUp(w: World, id: string): Promise<void> {
    finish(w, id, "s");
    await tick(w, 2);
    w.nodeTasks.set(taskIn(w, id, "b"), { costUsd: 2 });
    finish(w, id, "b");
    await tick(w);
    w.clock.pass(120);
    await tick(w);
    expect(attemptOf(w, id, "d")).toMatchObject({ state: "waiting" });
  }

  it("goes on after the revision", async () => {
    const w = await started(forked(spent));
    await tick(w);
    const id = run(w).id;
    await usedUp(w, id);

    await revise(w, id, { graph: forked(more) }, "human");
    await tick(w);

    expect(attemptOf(w, id, "d").state).toBe("running");
  });

  it("goes on when the run above is the one raised", async () => {
    const { w, top, shape } = await nestedWorld(
      forked(),
      {},
      { limits: spent },
    );
    await tick(w, 2);
    const child = childOf(w, top).id;
    await usedUp(w, child);

    const graph = outer(shape, {}, { limits: more });
    await revise(w, top, { graph }, "human");
    await tick(w);

    expect(attemptOf(w, child, "d").state).toBe("running");
  });
});
