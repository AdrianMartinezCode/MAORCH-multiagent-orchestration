// `workflow` status with `graph: true`: the graph that a run follows now, as
// `revise` takes it.
import { describe, expect, it } from "vitest";
import { agentStep, content } from "./support/shape-use-cases.ts";
import { loopedRun } from "./support/status-run.ts";
import { turns } from "./support/workflow-turns.ts";

type Call = (args: Record<string, unknown>) => Promise<string>;

const end = { id: "done", kind: "end", name: "done", result: "success" };
const FOOTER = /\nPart (\d+) of (\d+)\.[^\n]*$/;

/** The graph of `run`, its parts joined with nothing between them. */
async function graphOf(call: Call, run: string) {
  const parts: string[] = [];
  for (let part = 1; part < 20; part++) {
    const args = { action: "status", run, graph: true, part };
    const out = await call(args);
    const footer = FOOTER.exec(out);
    parts.push(out.slice(0, footer?.index));
    if (!footer || footer[1] === footer[2]) break;
  }
  return JSON.parse(parts.join("")) as Record<string, unknown>;
}

async function started(args: Record<string, unknown>, define?: unknown) {
  const w = turns();
  const task = w.task();
  const turn = w.turn({ task });
  if (define) {
    await turn.call({ action: "define", graph: define, persistent: true });
  }
  const answer = await turn.call({ action: "start", budget_usd: 1, ...args });
  const run = w.store.workflowRuns.ofOwnerTask(task)[0]?.id as string;
  if (!run) throw new Error(answer);
  return { ...w, run, call: turn.call };
}

/** The JSON given back unchanged changes nothing and has no problem. */
async function roundTrip(
  w: Pick<ReturnType<typeof turns>, "store"> & { run: string; call: Call },
) {
  const now = () => {
    const graph = w.store.workflowRuns.get(w.run)?.state.graph;
    const shapes = w.store.workflowRuns.graphs(w.run).at(-1)?.shapes;
    return { graph, shapes };
  };
  const before = now();
  const graph = await graphOf(w.call, w.run);
  const out = await w.call({
    action: "revise",
    run: w.run,
    reason: "unchanged",
    graph,
  });
  expect(out).toContain(`Revised the run \`${w.run}\`. No step changed.`);
  expect(now()).toEqual(before);
  expect(await graphOf(w.call, w.run)).toEqual(graph);
  return graph;
}

describe("status of a run with graph", () => {
  it("round trips the graph of a stored shape, with the agent it chose", async () => {
    const shape = content({
      nodes: [{ ...agentStep, agent: ["builder", "reviewer"] }, end],
    });
    const w = await started(
      { shape: "review-loop", agents: { a: "reviewer" } },
      shape,
    );
    const graph = await roundTrip(w);
    expect(graph.nodes).toMatchObject([{ id: "a", agent: "reviewer" }, end]);
  });

  it("round trips a drawn graph", async () => {
    const w = await started({ graph: content() });
    const graph = await roundTrip(w);
    expect(graph).toMatchObject({ start: "a" });
    // One part: the whole answer is the JSON.
    const out = await w.call({ action: "status", run: w.run, graph: true });
    expect(JSON.parse(out)).toEqual(graph);
    expect(out).toMatchInlineSnapshot(
      `"{"start":"a","nodes":[{"id":"a","kind":"agent","agent":"builder","instructions":"Do it","outcomes":["done"]},{"id":"done","kind":"end","name":"done","result":"success"}],"edges":[{"from":"a","to":"done","on":"done"}]}"`,
    );
  });

  it("gives the revised graph, not the one of the start", async () => {
    const w = await started({ graph: content() });
    await w.call({
      action: "revise",
      run: w.run,
      reason: "more",
      graph: content({
        nodes: [agentStep, { ...agentStep, id: "b" }, end],
        edges: [
          { from: "a", to: "b", on: "done" },
          { from: "b", to: "done", on: "done" },
        ],
      }),
    });
    const graph = await roundTrip(w);
    expect(graph.nodes).toMatchObject([{ id: "a" }, { id: "b" }, end]);
  });

  it("round trips a run under way, with a loop and a list", async () => {
    await roundTrip(await loopedRun());
  });

  it("round trips documents, parameters, a nested shape and for_each, in parts", async () => {
    const text = `Read "this".\n${"x".repeat(45_000)} 🚀`;
    const outer = content({
      name: "outer",
      parameters: [
        { name: "files", type: "list", description: "Files", required: true },
      ],
      documents: [{ name: "guide", text }],
      nodes: [
        {
          ...agentStep,
          documents: ["guide"],
          for_each: { over: { parameter: "files" } },
        },
        { id: "sub", kind: "workflow", shape: "inner", outcomes: ["done"] },
        end,
      ],
      edges: [
        { from: "a", to: "sub", on: "done" },
        { from: "sub", to: "done", on: "done" },
      ],
    });
    const w = await started(
      { graph: outer, parameters: { files: ["a.ts"] } },
      content({ name: "inner" }),
    );

    const first = await w.call({ action: "status", run: w.run, graph: true });
    expect(first).toMatch(
      new RegExp(
        `\\nPart 1 of 3\\. Join the parts with nothing between them\\. Next: \`workflow\` \\(\`action: "status"\`, \`run: "${w.run}"\`, \`graph: true\`, \`part: 2\`\\)\\.$`,
      ),
    );
    expect(first.length).toBeLessThan(21_000);
    expect(
      await w.call({ action: "status", run: w.run, graph: true, part: 4 }),
    ).toBe("The answer has 3 parts.");

    const graph = await roundTrip(w);
    expect(graph.documents).toEqual([{ name: "guide", text }]);
    expect(graph.nodes).toMatchObject([
      { for_each: { over: { parameter: "files" } } },
      { shape: "inner" },
      end,
    ]);
  });

  it("gives an agent on a step, or of another task, what it gets without it", async () => {
    const w = await loopedRun();
    const on = w.store.workflowRuns
      .attempts(w.run)
      .findLast((a) => a.state !== "ended" && a.by?.kind === "task")?.by?.id;
    const onStep = w.turn({ agent: "builder", task: on as string });
    const other = w.turn({ agent: "builder", task: w.task("beta", "builder") });
    for (const { call } of [onStep, other]) {
      const without = await call({ action: "status", run: w.run });
      const out = await call({ action: "status", run: w.run, graph: true });
      expect(out).toBe(without);
      expect(out).not.toContain("instructions");
    }
    expect(on).toBeDefined();
  });

  it("refuses `graph` without a run, or with a step", async () => {
    const w = await started({ graph: content() });
    const call = { action: "status", graph: true };
    expect(await w.call(call)).toContain("`graph` goes with `run`.");
    for (const extra of [{ node: "a" }, { item: 1 }, { execution: 1 }]) {
      expect(await w.call({ ...call, run: w.run, ...extra })).toContain(
        "`graph` does not go with `node`, `item` or `execution`.",
      );
    }
    expect(
      await w.call({ action: "status", run: w.run, graph: false }),
    ).toContain("Steps:");
  });
});
