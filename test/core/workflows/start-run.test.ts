import { describe, expect, it } from "vitest";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import type {
  RunSource,
  StartAnswer,
} from "../../../src/features/workflows/domain/model/run-request.ts";
import { runWorld } from "./support/engine-fakes.ts";
import { agentStep, content, nesting } from "./support/shape-use-cases.ts";

type World = ReturnType<typeof runWorld>;
type Ask = {
  parameters?: Record<string, string>;
  budgetUsd?: number | undefined;
  agents?: Record<string, string>;
  approved?: boolean;
  agent?: string;
  task?: string;
};

const starter = { agent: "builder", task: "t1", project: "p1" };

const start = (w: World, source: RunSource, ask: Ask = {}) =>
  w.start.execute(
    new StartRunCommand(
      {
        ...starter,
        agent: ask.agent ?? starter.agent,
        task: ask.task ?? starter.task,
      },
      source,
      ask.parameters,
      ask.budgetUsd,
      ask.agents,
      ask.approved,
    ),
  );

const used = (ref: string): RunSource => ({ kind: "shape", ref });
const drawn = (extra: Record<string, unknown> = {}): RunSource => ({
  kind: "drawn",
  content: content(extra),
});

const graphOf = (extra: Record<string, unknown> = {}) => {
  const { name, title, description, when_to_use, not_for, ...graph } =
    content(extra);
  return graph;
};

const withAgent = (agent: unknown) => ({
  nodes: [{ ...agentStep, agent }, content().nodes[1]],
});

const topic = {
  parameters: [
    {
      name: "topic",
      type: "text",
      description: "What",
      required: false,
      default: "all",
    },
  ],
};

function runOf(answer: StartAnswer) {
  if (answer.kind !== "started") {
    throw new Error(`not started: ${JSON.stringify(answer)}`);
  }
  return answer.run;
}

function problemsOf(answer: StartAnswer) {
  if (answer.kind !== "refused") {
    throw new Error(`not refused: ${answer.kind}`);
  }
  return answer.problems;
}

const places = (answer: StartAnswer) => problemsOf(answer).map((p) => p.at);

const nothingStored = (w: World, shapes = 0) => {
  expect(w.runs.list({ limit: 100 })).toHaveLength(0);
  expect(w.shapes.list()).toHaveLength(shapes);
};

describe("start-run: sources", () => {
  it("uses a stored shape as it is", async () => {
    const w = runWorld();
    const shape = w.shape(content());

    const run = runOf(await start(w, used(shape.id)));

    expect(run).toMatchObject({
      made: "used",
      shape: { id: shape.id, version: 1 },
      status: "open",
      ownerAgent: "builder",
      ownerTask: "t1",
      counter: 0,
    });
    expect(w.runs.get(run.id)).toMatchObject({ status: "open" });
    expect(w.shapes.list()).toHaveLength(1);
  });

  it("stores a changed graph as a new shape made from its base", async () => {
    const w = runWorld();
    const base = w.shape(content());

    const run = runOf(
      await start(w, {
        kind: "changed",
        ref: base.id,
        graph: graphOf(withAgent("reviewer")),
      }),
    );

    expect(run.made).toBe("adapted");
    expect(run.madeFrom).toEqual({ id: base.id, version: 1 });
    expect(run.shape.id).not.toBe(base.id);
    expect(w.shapes.get(run.shape.id)).toMatchObject({
      lifetime: "ephemeral",
      name: base.name,
      title: base.title,
      whenToUse: base.whenToUse,
      graph: { nodes: [{ agent: "reviewer" }, {}] },
    });
  });

  it("stores a drawn graph as a new ephemeral shape", async () => {
    const w = runWorld();

    const run = runOf(await start(w, drawn()));

    expect(run.made).toBe("drawn");
    expect(run.madeFrom).toBeUndefined();
    expect(w.shapes.get(run.shape.id)).toMatchObject({
      lifetime: "ephemeral",
      name: "review-loop",
    });
  });
});

describe("start-run: the first graph", () => {
  it("keeps the default or given parameters", async () => {
    const w = runWorld();

    const byDefault = runOf(await start(w, drawn(topic)));
    const given = runOf(
      await start(w, drawn(topic), { parameters: { topic: "bugs" } }),
    );

    expect(w.runs.graphs(byDefault.id)[0]).toMatchObject({
      revision: 0,
      parameters: { topic: "all" },
    });
    expect(w.runs.graphs(given.id)[0]?.parameters).toEqual({ topic: "bugs" });
  });

  it("keeps the versions of every nested shape", async () => {
    const w = runWorld();
    const deep = w.shape(content({ name: "deep-flow" }));
    const mid = w.shape(nesting(deep.id, { name: "mid-flow" }));

    const run = runOf(await start(w, drawn(nesting(mid.id))));

    expect(w.runs.graphs(run.id)[0]?.shapes).toEqual({
      [mid.id]: { id: mid.id, version: 1 },
      [`${mid.id}/${deep.id}`]: { id: deep.id, version: 1 },
    });
  });

  it("keeps its nested versions when a nested shape changes later", async () => {
    const w = runWorld();
    const inner = w.shape(content({ name: "inner-flow" }));
    const run = runOf(await start(w, drawn(nesting(inner.id))));

    w.shapes.addVersion({ ...inner, version: 2 });

    expect(w.runs.graphs(run.id)[0]?.shapes).toEqual({
      [inner.id]: { id: inner.id, version: 1 },
    });
  });

  it.each([
    ["the chosen", { a: "reviewer" }, "reviewer"],
    ["the first", {}, "builder"],
  ])("puts %s agent of a list in the graph", async (_, agents, agent) => {
    const w = runWorld();

    const run = runOf(
      await start(w, drawn(withAgent(["builder", "reviewer"])), { agents }),
    );

    expect(w.runs.graphs(run.id)[0]?.graph.nodes[0]).toMatchObject({ agent });
  });
});

describe("start-run: refusals", () => {
  it.each([
    ["there is no owner task", { task: "t9" }, {}],
    ["the agent is not the task's", { agent: "reviewer" }, {}],
    ["the task ended", {}, { state: "completed" as const }],
  ])("refuses when %s", async (_, ask, task) => {
    const w = runWorld();
    w.ownerTasks.put(task);

    const answer = await start(w, drawn(), ask);

    expect(places(answer)).toContain("task");
    nothingStored(w);
  });

  it("advises creating a task when there is none", async () => {
    const w = runWorld();

    const answer = await start(w, drawn(), { task: "t9" });

    expect(problemsOf(answer)[0]?.problem).toMatch(/create/i);
  });

  it("tells every problem at once and leaves nothing behind", async () => {
    const w = runWorld();
    w.nodeTasks.answers.set("builder", { decision: "never", reason: "no" });

    const answer = await start(w, drawn(topic), {
      parameters: { nope: "x" },
      agents: { a: "reviewer" },
      budgetUsd: -1,
    });

    const at = places(answer).join(" ");
    expect(at).toMatch(/parameter nope/);
    expect(at).toMatch(/agents/);
    expect(at).toMatch(/budget/i);
    expect(problemsOf(answer).length).toBeGreaterThanOrEqual(4);
    nothingStored(w);
  });

  it.each([
    ["a drawn graph with problems", drawn({ start: "zz" })],
    ["an unknown shape", used("nope")],
  ])("refuses %s", async (_, source) => {
    const w = runWorld();

    expect(problemsOf(await start(w, source)).length).toBeGreaterThan(0);
    nothingStored(w);
  });

  it("refuses a changed graph with problems", async () => {
    const w = runWorld();
    const base = w.shape(content());

    const answer = await start(w, {
      kind: "changed",
      ref: base.id,
      graph: graphOf({ start: "zz" }),
    });

    expect(answer.kind).toBe("refused");
    nothingStored(w, 1);
  });

  it("refuses a stored shape whose agent is gone", async () => {
    const w = runWorld();
    const shape = w.shape(content(withAgent("writer")));
    w.agents.delete("writer");

    const answer = await start(w, used(shape.id));

    expect(answer.kind).toBe("refused");
    nothingStored(w, 1);
  });

  it.each([
    ["a parameter that is unknown", { parameters: { nope: "x" } }, /param/],
    [
      "an agent for a node with no list",
      { agents: { a: "builder" } },
      /agents/,
    ],
    ["a budget of zero", { budgetUsd: 0 }, /budget/i],
  ])("refuses %s", async (_, ask, at) => {
    const w = runWorld();

    expect(places(await start(w, drawn(), ask)).join(" ")).toMatch(at);
    nothingStored(w);
  });

  it("refuses a missing parameter value", async () => {
    const w = runWorld();
    const { default: _, ...needed } = {
      ...topic.parameters[0],
      required: true,
    };

    const answer = await start(w, drawn({ parameters: [needed] }));

    expect(places(answer)).toContain("parameter topic");
  });

  it("refuses an agent that is not in the node's list", async () => {
    const w = runWorld();

    const answer = await start(w, drawn(withAgent(["builder", "reviewer"])), {
      agents: { a: "writer" },
    });

    expect(places(answer).join(" ")).toMatch(/agents/);
  });

  it("refuses an agent of a nested shape that may never get a task", async () => {
    const w = runWorld();
    const inner = w.shape(
      content({ name: "inner-flow", ...withAgent("writer") }),
    );
    w.nodeTasks.answers.set("writer", { decision: "never", reason: "no" });

    const answer = await start(w, drawn(nesting(inner.id)));

    expect(answer.kind).toBe("refused");
    nothingStored(w, 1);
  });

  it("asks the gate once per agent, and not for $owner", async () => {
    const w = runWorld();
    const inner = w.shape(content({ name: "inner-flow" }));
    const outer = nesting(inner.id);

    const steps = [agentStep, { ...agentStep, id: "b", agent: "$owner" }];
    const edges = [
      { from: "a", to: "b", on: "done" },
      { from: "b", to: "n", on: "done" },
      ...outer.edges,
    ];
    const source = drawn({
      ...outer,
      start: "a",
      nodes: [...steps, ...outer.nodes],
      edges,
    });

    runOf(await start(w, source));

    expect(w.nodeTasks.asked.map((ask) => ask.to)).toEqual(["builder"]);
  });

  it.each(["wait", "ask"] as const)(
    "starts when the gate says %s",
    async (decision) => {
      const w = runWorld();
      w.nodeTasks.answers.set("builder", { decision, reason: "later" });

      expect((await start(w, drawn())).kind).toBe("started");
    },
  );

  it("refuses a sixth run of the owner task", async () => {
    const w = runWorld();
    const shape = w.shape(content());
    for (let i = 0; i < 5; i++) {
      runOf(await start(w, used(shape.id), { budgetUsd: 1 }));
    }

    const answer = await start(w, used(shape.id), { budgetUsd: 1 });

    expect(answer.kind).toBe("refused");
    expect(w.runs.list({ limit: 100 })).toHaveLength(5);
  });

  it("does not count nested runs toward the five", async () => {
    const w = runWorld();
    const shape = w.shape(content());
    const first = runOf(await start(w, used(shape.id), { budgetUsd: 1 }));
    for (let i = 1; i < 5; i++) {
      const parent = { runId: first.id, node: "a", execution: i, try: 1 };
      w.runs.open(
        { ...first, id: `n${i}`, parent },
        { ...w.runs.graphs(first.id)[0]!, runId: `n${i}` },
      );
    }

    expect((await start(w, used(shape.id))).kind).toBe("started");
  });

  it("refuses a run with no money limit at all", async () => {
    const w = runWorld();
    w.ownerTasks.put({ leftUsd: undefined });

    expect((await start(w, drawn())).kind).toBe("refused");
    nothingStored(w);
  });

  it("does not refuse a tainted owner", async () => {
    const w = runWorld();
    w.ownerTasks.put({ tainted: true });

    expect((await start(w, drawn())).kind).toBe("started");
  });
});

describe("start-run: budget and approval", () => {
  const limited = (budget_usd: number) => drawn({ limits: { budget_usd } });

  it.each([
    ["the command's", drawn(), 2, 2],
    ["the graph's", limited(3), undefined, 3],
    ["the smaller", limited(3), 4, 3],
    ["no", drawn(), undefined, undefined],
  ])("gives the run %s budget", async (_, source, budgetUsd, expected) => {
    const w = runWorld();

    const run = runOf(await start(w, source, { budgetUsd }));

    expect(run.budgetUsd).toBe(expected);
  });

  it("asks for approval above the limit and stores nothing", async () => {
    const w = runWorld();
    w.ownerTasks.put({ leftUsd: 100 });

    const answer = await start(w, drawn(), { budgetUsd: 11 });

    expect(answer).toMatchObject({
      kind: "approval",
      usd: 11,
      agents: ["builder"],
    });
    nothingStored(w);
  });

  it.each([
    ["approved", { leftUsd: 100 }, { budgetUsd: 11, approved: true }],
    [
      "of a human's budget",
      { leftUsd: 100, humanBudget: true },
      { budgetUsd: 11 },
    ],
    ["within what the owner has left", { leftUsd: 10 }, { budgetUsd: 50 }],
    ["of exactly the limit", { leftUsd: 100 }, { budgetUsd: 10 }],
  ])("starts a run %s", async (_, task, ask) => {
    const w = runWorld();
    w.ownerTasks.put(task);

    expect((await start(w, drawn(), ask)).kind).toBe("started");
  });

  it.each([
    ["approval", 0],
    ["started", 2],
  ])("adds what open runs may still spend: %s", async (kind, costUsd) => {
    const w = runWorld();
    w.ownerTasks.put({ leftUsd: 100 });
    const first = runOf(await start(w, drawn(), { budgetUsd: 8 }));
    w.runs.addAttempt({
      runId: first.id,
      node: "a",
      execution: 1,
      try: 1,
      state: "running",
      costUsd,
      told: false,
      reminded: false,
    });

    const answer = await start(w, drawn(), { budgetUsd: 3 });

    expect(answer.kind).toBe(kind);
  });

  it("asks for another agent's shape when the owner has special powers", async () => {
    const w = runWorld();
    const inner = w.shape(content({ name: "inner-flow" }), "reviewer");
    w.special.add("builder");
    w.ownerTasks.put({ humanBudget: true });

    const answer = await start(w, drawn(nesting(inner.id)));

    expect(answer.kind).toBe("approval");
    nothingStored(w, 1);
    const approved = await start(w, drawn(nesting(inner.id)), {
      approved: true,
    });
    expect(approved.kind).toBe("started");
  });

  it("does not ask for its own shape", async () => {
    const w = runWorld();
    const shape = w.shape(content());
    w.special.add("builder");

    expect((await start(w, used(shape.id))).kind).toBe("started");
  });
});
