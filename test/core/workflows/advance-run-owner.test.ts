import { describe, expect, it } from "vitest";
import { FinishNodeCommand } from "../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import {
  advance,
  attempts,
  attemptsOf,
  edge,
  endStep,
  started,
  startIn,
  step,
  toOwner,
  type World,
} from "./support/engine-run.ts";
import { content } from "./support/shape-use-cases.ts";

const own = (id: string, extra: Record<string, unknown> = {}) =>
  step(id, { agent: "$owner", ...extra });

const one = (extra: Record<string, unknown> = {}) => ({
  nodes: [own("a", extra), endStep("done")],
  edges: [edge("a", "done")],
});

const fork = (b: unknown, c: unknown) => ({
  nodes: [step("a", { agent: "$owner" }), b, c, endStep("done")],
  edges: [edge("a", "b"), edge("a", "c"), edge("b", "done"), edge("c", "done")],
});

const owner = { agent: "builder", task: "t1" };

const finish = async (
  w: World,
  by = owner,
  at?: { run?: string; node?: string; item?: number },
) => w.finishNode.execute(new FinishNodeCommand(by, "done", {}, at));

const told = (answer: Awaited<ReturnType<typeof finish>>) =>
  answer.kind === "refused" ? answer.problems.join("\n") : "";

const ids = (w: World) => w.runs.list({ limit: 10 }).map((r) => r.id);

async function going(graph: Record<string, unknown> = one()) {
  const w = await started(graph);
  // The owner is at work, so nothing reminds it.
  w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
  await advance(w);
  return w;
}

describe("advance-run: steps of the owner", () => {
  it("hands a due step to the owner once, with no task", async () => {
    const w = await going();
    await advance(w);
    await advance(w);
    expect(toOwner(w)).toHaveLength(1);
    expect(toOwner(w)[0]?.body).toMatch(/Run `[^`]+` has a step for you: `a`/);
    expect(attempts(w)).toMatchObject([
      { state: "running", by: { kind: "message" }, costUsd: 0 },
    ]);
    expect(w.nodeTasks.created).toEqual([]);
  });

  it("hands out the owner steps of a run one at a time", async () => {
    const w = await going(fork(own("b"), own("c")));
    await finish(w);
    await advance(w);
    await advance(w);
    expect(toOwner(w)).toHaveLength(2);
    expect(attempts(w).filter((a) => a.state === "running")).toHaveLength(1);
  });

  it("runs an owner step beside an agent step", async () => {
    const w = await going(fork(own("b"), step("c")));
    await finish(w);
    await advance(w);
    expect(attemptsOf(w, "b")).toMatchObject([{ state: "running" }]);
    expect(attemptsOf(w, "c")).toMatchObject([{ state: "running" }]);
  });

  it("applies no timeout or retry to an owner step", async () => {
    const w = await going(one({ timeout: 10, retry: 2 }));
    w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
    w.clock.pass(60);
    await advance(w);
    expect(attempts(w)).toMatchObject([{ try: 1, state: "running" }]);
  });
});

describe("finish-node: steps of the owner", () => {
  it("ends the only running owner step at once", async () => {
    const w = await going();
    expect((await finish(w)).kind).toBe("stored");
    expect(attempts(w)).toMatchObject([
      { state: "ended", outcome: "done", outputs: {} },
    ]);
  });

  it("holds the step of another run until this one ends", async () => {
    const w = await going();
    await startIn(w, one());
    // The newest is listed first, and the oldest is advanced first.
    const [second, first] = ids(w) as [string, string];
    await w.advanceOpen.execute();
    expect(w.runs.attempts(second)).toMatchObject([
      { state: "waiting", reason: `after your step \`a\` of run \`${first}\`` },
    ]);
    const named = await finish(w, owner, { run: first, node: "a" });
    expect(named.kind).toBe("stored");
    await w.advanceOpen.execute();
    expect(w.runs.attempts(second)).toMatchObject([{ state: "running" }]);
  });

  it("refuses another agent and an item", async () => {
    const w = await going();
    const other = await finish(w, { agent: "reviewer", task: "t1" });
    expect(other.kind).toBe("refused");
    const item = await finish(w, owner, { item: 0 });
    expect(item.kind).toBe("refused");
    expect(attempts(w)).toMatchObject([{ state: "running" }]);
  });

  it("keeps the owner and an agent off each other's steps", async () => {
    const w = await going(fork(own("b"), step("c", { agent: "reviewer" })));
    await finish(w);
    await advance(w);
    const run = ids(w)[0] as string;
    const agents = await finish(w, owner, { run, node: "c" });
    expect(agents.kind).toBe("refused");
    const owners = await finish(
      w,
      { agent: "reviewer", task: "task-1" },
      { run, node: "b" },
    );
    expect(owners.kind).toBe("refused");
    expect(attemptsOf(w, "b")).toMatchObject([{ state: "running" }]);
  });

  it("names both when the task is a node task and has own steps", async () => {
    const w = await going({
      nodes: [step("a"), endStep("done")],
      edges: [edge("a", "done")],
    });
    w.ownerTasks.put({ id: "task-1", thread: "task:task-1" });
    const inner = { agent: "builder", task: "task-1" };
    const answer = await w.start.execute(
      new StartRunCommand(
        { ...inner, project: "p1" },
        {
          kind: "drawn",
          content: content({
            start: "mine",
            nodes: [own("mine"), endStep("done")],
            edges: [edge("mine", "done")],
          }),
        },
      ),
    );
    if (answer.kind !== "started") throw new Error(JSON.stringify(answer));
    await w.advanceOpen.execute();
    const refused = told(await finish(w, inner));
    expect(refused).toContain("mine");
    for (const id of ids(w)) expect(refused).toContain(id);
    const named = await finish(w, inner, { run: answer.run.id, node: "mine" });
    expect(named.kind).toBe("stored");
  });
});
