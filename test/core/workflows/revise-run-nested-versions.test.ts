// A revision keeps the versions of the nested shapes that the run already
// uses: only a node that is new, or names another shape, takes the latest.
import { describe, expect, it } from "vitest";
import { ReviseRunCommand } from "../../../src/features/workflows/commands/revise-run/revise-run.command.ts";
import { runWorld } from "./support/engine-fakes.ts";
import {
  edge,
  endStep,
  startIn,
  step,
  type World,
} from "./support/engine-run.ts";
import {
  childOf,
  defined,
  outer,
  simple,
  sub,
  tick,
} from "./support/nested.ts";

const owner = { agent: "builder", task: "t1", project: "p1" };

/** `a`, then the nested nodes in a row, then the end. */
function chain(...nested: ReturnType<typeof sub>[]) {
  const ids = ["a", ...nested.map((n) => n.id), "done"];
  return {
    start: "a",
    nodes: [step("a"), ...nested, endStep("done")],
    edges: ids.slice(1).map((to, i) => edge(ids[i] as string, to)),
  };
}

let drafts = 0;

/** Stores the next version of the shape `id`, with the graph `graph`. */
function change(w: World, id: string, graph: Record<string, unknown>) {
  const held = w.shapes.get(id);
  if (!held) throw new Error(`no shape ${id}`);
  drafts += 1;
  // Another shape is defined only to have the graph read as one.
  const drawn = w.shapes.get(defined(w, `draft-${drafts}`, graph))?.graph;
  if (!drawn) throw new Error("the graph was not read");
  w.shapes.addVersion({ ...held, graph: drawn, version: held.version + 1 });
}

const renamed = (end: string) => ({
  start: "a",
  nodes: [step("a"), endStep(end)],
  edges: [edge("a", end)],
});

function world() {
  const w = runWorld();
  w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
  return w;
}

async function revise(
  w: World,
  id: string,
  graph: Record<string, unknown>,
  by: "human" | typeof owner = owner,
) {
  const answer = await w.revise.execute(
    new ReviseRunCommand(by, id, { reason: "more", graph }),
  );
  expect(answer).toMatchObject({ kind: "revised" });
}

/** The version of each nested shape of the run, by its place. */
const versionsOf = (w: World, runId: string) =>
  Object.fromEntries(
    Object.entries(w.runs.graphs(runId).at(-1)?.shapes ?? {}).map(
      ([key, { version }]) => [key, version],
    ),
  );

describe("the versions of nested shapes in a revision", () => {
  it("keeps the version of a node that stays", async () => {
    const w = world();
    const kept = defined(w, "kept-flow");
    const added = defined(w, "added-flow");
    const run = await startIn(w, chain(sub("n", kept)));
    change(w, kept, simple({ budget_usd: 1 }));
    change(w, added, simple({ budget_usd: 1 }));

    await revise(w, run, chain(sub("n", kept), sub("m", added)));

    expect(versionsOf(w, run)).toEqual({ [kept]: 1, [added]: 2 });
  });

  it("takes the latest for a node that names another shape", async () => {
    const w = world();
    const first = defined(w, "first-flow");
    const second = defined(w, "second-flow");
    const run = await startIn(w, chain(sub("n", first)));
    change(w, second, simple({ budget_usd: 1 }));

    await revise(w, run, chain(sub("n", second)));

    expect(versionsOf(w, run)).toEqual({ [second]: 2 });
  });

  it("takes the latest for a new node, also of a shape it once used", async () => {
    const w = world();
    const inner = defined(w, "inner-flow");
    const run = await startIn(w, chain(sub("n", inner)));
    change(w, inner, simple({ budget_usd: 1 }));

    await revise(w, run, chain(sub("m", inner)));

    expect(versionsOf(w, run)).toEqual({ [inner]: 2 });
  });

  it("gives one version to two nodes of one shape: the one it has", async () => {
    const w = world();
    const inner = defined(w, "inner-flow");
    const run = await startIn(w, chain(sub("n", inner)));
    change(w, inner, simple({ budget_usd: 1 }));

    await revise(w, run, chain(sub("n", inner), sub("m", inner)));

    expect(versionsOf(w, run)).toEqual({ [inner]: 1 });
  });

  it("checks the graph against the kept version, not the latest", async () => {
    const w = world();
    const inner = defined(w, "inner-flow");
    const run = await startIn(w, chain(sub("n", inner)));
    // The latest version has no end `done`, which the run's graph routes on.
    change(w, inner, renamed("other"));

    await revise(w, run, chain(sub("n", inner, { budget_usd: 1 })));

    expect(versionsOf(w, run)).toEqual({ [inner]: 1 });
  });

  /** A run that nests `middle`, which nests `leaf`. */
  async function twoLevels() {
    const w = world();
    const leaf = defined(w, "leaf-flow");
    const middle = defined(w, "middle-flow", outer(leaf));
    const top = await startIn(w, outer(middle, { budget_usd: 2 }));
    return { w, leaf, middle, top };
  }

  it("keeps the versions at every depth", async () => {
    const { w, leaf, middle, top } = await twoLevels();
    change(w, leaf, simple({ budget_usd: 1 }));
    change(w, middle, outer(leaf, { budget_usd: 1 }));

    await revise(w, top, outer(middle, { budget_usd: 2 }));

    expect(versionsOf(w, top)).toEqual({
      [middle]: 1,
      [`${middle}/${leaf}`]: 1,
    });
  });

  it("keeps them when the human revises a nested run", async () => {
    const { w, leaf, middle, top } = await twoLevels();
    await tick(w, 2);
    const child = childOf(w, top).id;
    change(w, leaf, simple({ budget_usd: 1 }));

    await revise(w, child, w.runs.get(child)?.state.graph as never, "human");

    expect(versionsOf(w, child)).toEqual({ [leaf]: 1 });
    expect(versionsOf(w, top)).toMatchObject({ [middle]: 1 });
  });
});
