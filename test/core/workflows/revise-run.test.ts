import { describe, expect, it } from "vitest";
import { ReviseRunCommand } from "../../../src/features/workflows/commands/revise-run/revise-run.command.ts";
import type { RunRevision } from "../../../src/features/workflows/domain/model/run-request.ts";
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
  toOwner,
  type World,
} from "./support/engine-run.ts";
import {
  attemptOf,
  childOf,
  finish,
  nestedWorld,
  tick,
} from "./support/nested.ts";

const owner = { agent: "builder", task: "t1", project: "p1" };

const revise = (
  w: World,
  change: Partial<RunRevision>,
  extra: {
    by?: "human" | typeof owner;
    id?: string;
    approved?: boolean;
  } = {},
) =>
  w.revise.execute(
    new ReviseRunCommand(
      extra.by ?? owner,
      extra.id ?? run(w).id,
      { reason: "a second step is needed", ...change },
      extra.approved,
    ),
  );

/** `a`, then `b`. */
const longer = (extra: Record<string, unknown> = {}) => ({
  start: "a",
  nodes: [step("a"), step("b", extra), endStep("done")],
  edges: [edge("a", "b"), edge("b", "done")],
});

/** `s`, then `b` and `c` side by side; `d` after `b`. */
const forked = (limits: Record<string, unknown>) => ({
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

describe("revise-run", () => {
  it("stores the new graph and the run goes on by it", async () => {
    const w = await started();
    await advance(w);
    w.clock.pass(1);

    const answer = await revise(w, { graph: longer() });

    expect(answer).toMatchObject({ kind: "revised" });
    expect(run(w).state.revision).toBe(1);
    expect(w.runs.graphs(run(w).id)).toMatchObject([
      { revision: 0, why: "start" },
      {
        revision: 1,
        by: "builder",
        why: "a second step is needed",
        at: "2027-01-01T00:01:00.000Z",
      },
    ]);
    done(w, "a");
    await advance(w);
    expect(attemptsOf(w, "b")).toMatchObject([{ state: "running" }]);
  });

  it("collects first what happened since the last tick", async () => {
    const w = await started(longer());
    await advance(w);
    done(w, "a");

    await revise(w, { graph: longer({ instructions: "Do b better" }) });

    expect(attemptsOf(w, "a")).toMatchObject([
      { state: "ended", outcome: "done" },
    ]);
    await advance(w);
    const brief = JSON.stringify(w.nodeTasks.created.at(-1));
    expect(brief).toContain("Do b better");
  });

  it("refuses with every problem at once and changes nothing", async () => {
    const w = await started();
    await advance(w);

    const answer = await revise(w, {
      reason: " ",
      graph: {
        start: "b",
        nodes: [step("b", { agent: "nobody" }), endStep("done")],
        edges: [edge("b", "done")],
      },
    });

    const said = JSON.stringify(answer);
    expect(answer.kind).toBe("refused");
    expect(said).toContain("needs a reason");
    expect(said).toContain("nobody");
    expect(said).toContain("cannot be removed");
    expect(run(w).state.revision).toBe(0);
    expect(w.runs.graphs(run(w).id)).toHaveLength(1);
    expect(w.nodeTasks.canceled).toEqual([]);
  });

  it("is for the owner in its task and the human, on an open run", async () => {
    const w = await started();
    await advance(w);

    for (const by of [
      { ...owner, agent: "reviewer" },
      { ...owner, task: "t2" },
    ]) {
      expect(await revise(w, { graph: longer() }, { by })).toMatchObject({
        kind: "refused",
      });
    }
    expect(await revise(w, { graph: longer() }, { by: "human" })).toMatchObject(
      { kind: "revised" },
    );
    expect(w.runs.graphs(run(w).id)[1]?.by).toBe("human");
    expect(await revise(w, {}, { id: "none" })).toMatchObject({
      kind: "refused",
    });

    done(w, "a");
    await advance(w);
    done(w, "b");
    await advance(w);
    expect(await revise(w, { budgetUsd: 2 })).toMatchObject({
      kind: "refused",
    });
  });

  it("asks the gate for the agent of a new step only", async () => {
    const w = await started();
    await advance(w);
    w.nodeTasks.asked.length = 0;
    w.nodeTasks.answers.set("writer", {
      decision: "never",
      reason: "you may not",
    });

    const answer = await revise(w, { graph: longer({ agent: "writer" }) });

    expect(answer).toEqual({
      kind: "refused",
      problems: [{ at: "node b", problem: "you may not" }],
    });
    expect(w.nodeTasks.asked.map((a) => a.to)).toEqual(["writer"]);
  });

  it("asks for an approval above the limit, and changes nothing", async () => {
    const w = await started();
    await revise(w, { budgetUsd: 1 });
    w.ownerTasks.put({ leftUsd: 40 });

    const answer = await revise(w, { budgetUsd: 20 });

    expect(answer).toMatchObject({ kind: "approval", usd: 20 });
    expect(run(w).budgetUsd).toBe(1);
    expect(run(w).state.revision).toBe(1);

    await revise(w, { budgetUsd: 20 }, { approved: true });
    expect(run(w).budgetUsd).toBe(20);
  });

  it("needs no approval from the human", async () => {
    const w = await started();
    w.ownerTasks.put({ leftUsd: 40 });
    await revise(w, { budgetUsd: 1 });

    await revise(w, { budgetUsd: 20 }, { by: "human" });

    expect(run(w).budgetUsd).toBe(20);
  });

  it("raises a budget only as far as the task has money", async () => {
    const w = await started();
    await revise(w, { budgetUsd: 1 });

    const answer = await revise(w, { budgetUsd: 9 }, { by: "human" });

    expect(answer).toMatchObject({
      kind: "refused",
      problems: [{ at: "budget" }],
    });
    expect(run(w).budgetUsd).toBe(1);
  });

  it("lets a run go on when its hours are raised", async () => {
    const w = await started(forked({ hours: 1 }));
    await advance(w);
    done(w, "s");
    await advance(w);
    await advance(w);
    w.clock.pass(61);
    done(w, "b");
    await advance(w);
    expect(attemptsOf(w, "d")).toMatchObject([
      { state: "waiting", reason: "the time of the run is over" },
    ]);

    await revise(w, { graph: forked({ hours: 3 }) });
    await advance(w);

    expect(attemptsOf(w, "d")).toMatchObject([{ state: "running" }]);
    expect(taskOf(w, "d")).toBeTruthy();
  });

  it("lets a nested run go on when the outer one gets more hours", async () => {
    const inner = forked({});
    const { w, top } = await nestedWorld(inner, {}, { limits: { hours: 1 } });
    await tick(w, 2);
    const child = childOf(w, top).id;
    finish(w, child, "s");
    await tick(w, 2);
    w.clock.pass(61);
    finish(w, child, "b");
    await tick(w);
    expect(attemptOf(w, child, "d").state).toBe("waiting");

    const graph = w.runs.graphs(top)[0]?.graph;
    const more = { ...json(graph), limits: { hours: 3 } };
    expect(await revise(w, { graph: more }, { id: top })).toMatchObject({
      kind: "revised",
    });
    expect(attemptOf(w, child, "d").reason).toBeUndefined();
    await tick(w);

    expect(attemptOf(w, child, "d").state).toBe("running");
  });

  it("gives a nested run that ran out the money added above", async () => {
    const { w, top } = await nestedWorld(
      forked({}),
      {},
      { limits: { budget_usd: 1 } },
    );
    await tick(w, 2);
    const child = childOf(w, top).id;
    finish(w, child, "s");
    await tick(w, 2);
    const spent = attemptOf(w, child, "b").by?.id ?? "";
    w.nodeTasks.set(spent, { costUsd: 2 });
    finish(w, child, "b");
    await tick(w);
    expect(attemptOf(w, child, "d").reason).toBe(
      "the budget of the run is used up",
    );
    const before = w.runs.get(child)?.budgetUsd ?? 0;

    await revise(w, { budgetUsd: 4 }, { id: top });
    await tick(w);

    expect(w.runs.get(child)?.budgetUsd).toBeCloseTo(before + 3);
    expect(attemptOf(w, child, "d").state).toBe("running");
  });

  it("counts as the owner acting", async () => {
    const w = await started({
      nodes: [step("a", { agent: "$owner" }), endStep("done")],
      edges: [edge("a", "done")],
    });
    await advance(w);
    await advance(w);
    expect(attemptsOf(w, "a")).toMatchObject([{ ownerReminded: true }]);

    await revise(w, { budgetUsd: 2 });

    expect(attemptsOf(w, "a")[0]?.ownerReminded).toBeUndefined();
    expect(toOwner(w).length).toBeGreaterThan(0);
  });
});

/** A stored graph of one `workflow` step and its end, as JSON. */
function json(graph: unknown): Record<string, unknown> {
  const { start, nodes, edges } = graph as {
    start: string;
    nodes: { id: string; kind: string }[];
    edges: { from: string; to: string; on: string }[];
  };
  return { start, nodes, edges };
}
