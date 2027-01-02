// The tool `workflow` of a turn: offered by opt in, and its five actions.
import { describe, expect, it } from "vitest";
import { ListTurnToolsQuery } from "../../../src/core/engine/list-turn-tools/list-turn-tools.query.ts";
import { ListTurnToolsUseCase } from "../../../src/core/engine/list-turn-tools/list-turn-tools.use-case.ts";
import { agentStep, content } from "./support/shape-use-cases.ts";
import { ephemeral, type Fields, persistent } from "./support/shapes.ts";
import { turns } from "./support/workflow-turns.ts";

const broken = content({
  nodes: [
    { ...agentStep, agent: "ghost1" },
    { ...agentStep, id: "b", agent: "ghost2" },
    { ...agentStep, id: "c", agent: "ghost3" },
    { id: "done", kind: "end", name: "done", result: "success" },
  ],
  edges: [
    { from: "a", to: "b", on: "done" },
    { from: "b", to: "c", on: "done" },
    { from: "c", to: "done", on: "done" },
  ],
});

/** `name` is also the id. */
const shape = (name: string, extra: Partial<Fields> = {}) =>
  persistent({ id: name, name, ...extra });

const jsonIn = (text: string) =>
  JSON.parse(
    text.slice(text.search(/^\s*\{/m), text.lastIndexOf("}") + 1),
  ) as Record<string, unknown>;

describe("opting in to workflow", () => {
  const names = (world: ReturnType<typeof turns>, agent: string) =>
    new ListTurnToolsUseCase(world.toolOffers)
      .execute(new ListTurnToolsQuery(world.spec(agent).spec, "t1"))
      .map((t) => t.name);

  it("keeps the tool from every agent on a server without the option", async () => {
    const world = turns(null);
    expect(names(world, "planner")).not.toContain("workflow");
    expect(await world.turn().call({ action: "list" })).toContain(
      "unknown tool 'workflow'",
    );
  });

  it("offers and runs the tool only for the agents the option names", async () => {
    const world = turns(
      (tool, agent) => tool === "workflow" && agent === "planner",
    );
    expect(names(world, "planner")).toContain("workflow");
    expect(names(world, "builder")).not.toContain("workflow");
    const other = world.turn({ agent: "builder" });
    expect(await other.call({ action: "list" })).toContain(
      "unknown tool 'workflow'",
    );
    world.store.shapes.add(shape("seen-flow"));
    expect(await world.turn().call({ action: "list" })).toContain("seen-flow");
  });
});

describe("workflow list", () => {
  it("shows recommended first, then own project, global and plugin, and no other project", async () => {
    const world = turns();
    const add = (name: string, scope: string) =>
      world.store.shapes.add(shape(name, { scope: scope as Fields["scope"] }));
    add("aa-plugin", "plugin:acme");
    add("bb-global", "global");
    add("cc-own", "project:alpha");
    add("dd-hidden", "project:beta");
    add("ee-picked", "global");
    const out = await world
      .turn({ task: world.task(), recommended: ["ee-picked"] })
      .call({ action: "list" });
    const order = ["ee-picked", "cc-own", "bb-global", "aa-plugin"].map((n) =>
      out.indexOf(n),
    );
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(out).not.toContain("dd-hidden");
  });

  it("matches the query on name, title, description and when_to_use, ignoring case", async () => {
    const world = turns();
    world.store.shapes.add(shape("zebra-name"));
    world.store.shapes.add(shape("by-title", { title: "A ZEBRA" }));
    world.store.shapes.add(shape("by-text", { description: "a Zebra" }));
    world.store.shapes.add(shape("by-when", { whenToUse: "zebra" }));
    world.store.shapes.add(shape("by-not-for", { notFor: "zebra" }));
    const out = await world.turn().call({ action: "list", query: "zebra" });
    for (const name of ["zebra-name", "by-title", "by-text", "by-when"]) {
      expect(out).toContain(name);
    }
    expect(out).not.toContain("by-not-for");
  });

  it("shows ref, texts, parameters and limits of a shape", async () => {
    const world = turns();
    const turn = world.turn({ task: world.task() });
    await turn.call({
      action: "define",
      graph: content({
        parameters: [
          {
            name: "target",
            type: "text",
            description: "Where",
            required: false,
            default: "trunk",
          },
        ],
        limits: { max_executions: 17 },
      }),
    });
    const out = await turn.call({ action: "list" });
    const [made] = world.store.shapes.list();
    for (const word of [
      made?.id ?? "nothing made",
      "Review loop",
      "A change",
      "A question",
      "target",
      "text",
      "trunk",
      "17",
    ]) {
      expect(out).toContain(word);
    }
  });

  it("shows at most 20 and says how many more", async () => {
    const world = turns();
    for (let i = 101; i <= 123; i++) world.store.shapes.add(shape(`flow-${i}`));
    const out = await world.turn().call({ action: "list" });
    expect(new Set(out.match(/flow-1\d\d/g)).size).toBe(20);
    expect(out).toContain("3 more");
  });

  it("hides ephemeral shapes of another tree and expired ones", async () => {
    const world = turns();
    const top = world.task();
    const add = (name: string, extra: Partial<Fields>) =>
      world.store.shapes.add(
        ephemeral({ id: name, name, scope: "project:alpha", ...extra }),
      );
    add("mine-flow", { topTask: top });
    add("stale-flow", { topTask: top, status: "expired" as never });
    add("theirs-flow", { topTask: world.task() });
    const child = world.task("alpha", "planner", top);
    const out = await world.turn({ task: child }).call({ action: "list" });
    expect(out).toContain("mine-flow");
    expect(out).not.toContain("stale-flow");
    expect(out).not.toContain("theirs-flow");
  });
});

describe("workflow get", () => {
  it("shows the graph in lines and as JSON that define takes back", async () => {
    const world = turns();
    world.store.shapes.add(shape("line-flow"));
    const turn = world.turn({ task: world.task() });
    const out = await turn.call({ action: "get", shape: "line-flow" });
    expect(out).toContain("graph, starting at a:");
    const graph = jsonIn(out);
    expect(graph).toMatchObject({ name: "line-flow", start: "a" });
    expect(await turn.call({ action: "define", graph })).not.toContain(
      "error:",
    );
    expect(world.store.shapes.list()).toHaveLength(2);
  });

  it("gets an older version after define made a new one", async () => {
    const world = turns();
    const turn = world.turn({ task: world.task() });
    await turn.call({ action: "define", graph: content() });
    const id = world.store.shapes.list()[0]?.id as string;
    await turn.call({
      action: "define",
      graph: content({ title: "Second title" }),
      shape: id,
      version: 1,
    });
    expect(world.store.shapes.list()).toMatchObject([{ id, version: 2 }]);
    expect(await turn.call({ action: "get", shape: id })).toContain(
      "Second title",
    );
    const old = await turn.call({ action: "get", shape: id, version: 1 });
    expect(old).toContain("Review loop");
    expect(old).not.toContain("Second title");
  });
});

describe("workflow check", () => {
  it("names every problem, one `at: problem` per line", async () => {
    const out = await turns().turn().call({ action: "check", graph: broken });
    for (const ghost of ["ghost1", "ghost2", "ghost3"]) {
      expect(out).toMatch(new RegExp(`^.+: .*${ghost}`, "m"));
    }
  });

  it("shows a clean graph in lines with the most executions", async () => {
    const out = await turns()
      .turn()
      .call({ action: "check", graph: content() });
    expect(out).toContain("graph, starting at a:");
    expect(out).toMatch(/execution/i);
  });

  it("warns of effort on an agent that does not run on claude-code", async () => {
    const turn = turns().turn();
    const check = (agent: string) =>
      turn.call({
        action: "check",
        graph: content({
          nodes: [
            { ...agentStep, agent, effort: "high" },
            { id: "done", kind: "end", name: "done", result: "success" },
          ],
        }),
      });
    expect(await check("builder")).toMatch(/warning[\s\S]*effort/i);
    const claude = await check("reviewer");
    expect(claude).toContain("graph, starting at a:");
    expect(claude).not.toMatch(/warning/i);
  });
});

describe("workflow define and persist", () => {
  it("defines an ephemeral shape and names its id, through agentbus too", async () => {
    const world = turns();
    const turn = world.turn({ task: world.task(), path: "agentbus" });
    const out = await turn.call({ action: "define", graph: content() });
    const [made] = world.store.shapes.list();
    expect(made).toMatchObject({ lifetime: "ephemeral" });
    expect(out).toContain(made?.id);
    expect(JSON.stringify(world.written)).toContain("workflow");
  });

  it("defines a persistent shape in the own project by default", async () => {
    const world = turns();
    await world
      .turn({ task: world.task() })
      .call({ action: "define", graph: content(), persistent: true });
    expect(world.store.shapes.list()).toMatchObject([
      { lifetime: "persistent", scope: "project:alpha" },
    ]);
    const other = world.turn({ task: world.task("beta") });
    expect(await other.call({ action: "list" })).not.toContain("review-loop");
  });

  it("persists an ephemeral shape by id under a new name", async () => {
    const world = turns();
    const turn = world.turn({ task: world.task() });
    await turn.call({ action: "define", graph: content() });
    const id = world.store.shapes.list()[0]?.id;
    await turn.call({ action: "persist", shape: id, name: "kept-flow" });
    expect(world.store.shapes.list()).toContainEqual(
      expect.objectContaining({
        name: "kept-flow",
        lifetime: "persistent",
        scope: "project:alpha",
      }),
    );
  });

  it("does not persist from a tainted thread", async () => {
    const world = turns();
    const task = world.task();
    await world.turn({ task }).call({ action: "define", graph: content() });
    const id = world.store.shapes.list()[0]?.id;
    const out = await world
      .turn({ task, tainted: true })
      .call({ action: "persist", shape: id });
    expect(out).toMatch(/tainted|approval/i);
    expect(world.store.shapes.list()).toHaveLength(1);
  });

  it("reads but does not write from a thread that is no task", async () => {
    const world = turns();
    world.store.shapes.add(shape("line-flow"));
    const turn = world.turn();
    expect(await turn.call({ action: "list" })).toContain("line-flow");
    expect(await turn.call({ action: "get", shape: "line-flow" })).toContain(
      "graph, starting at",
    );
    expect(await turn.call({ action: "check", graph: content() })).toContain(
      "graph, starting at",
    );
    for (const args of [
      { action: "define", graph: content() },
      { action: "persist", shape: "line-flow" },
    ]) {
      const out = await turn.call(args);
      expect(out).toMatch(/^error: .*task/);
      expect(out).not.toContain("    at ");
    }
    expect(world.store.shapes.list()).toHaveLength(1);
  });

  it("answers a broken persistent global define with every problem and asks nothing", async () => {
    const world = turns();
    const out = await world.turn({ task: world.task() }).call({
      action: "define",
      graph: broken,
      persistent: true,
      scope: "global",
    });
    expect(out).toMatch(/^error: /);
    for (const ghost of ["ghost1", "ghost2", "ghost3"]) {
      expect(out).toContain(ghost);
    }
    expect(world.store.approvals.pending()).toEqual([]);
  });
});
