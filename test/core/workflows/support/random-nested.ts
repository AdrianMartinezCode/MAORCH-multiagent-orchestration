// Random shapes of up to three levels, as JSON: steps of agents, of the owner
// and of people, and `workflow` steps with and without `for_each`, one after
// the other or two side by side, with loops.
import type { mulberry32 } from "./random-graphs.ts";

type Random = ReturnType<typeof mulberry32>;

export type Drawn = {
  readonly start: string;
  readonly parameters: readonly unknown[];
  readonly nodes: readonly Record<string, unknown>[];
  readonly edges: readonly {
    readonly from: string;
    readonly to: string;
    readonly on: string;
    readonly max_times?: number;
  }[];
};

export const PARAMETERS = [
  { name: "list", type: "list", description: "", required: true },
  { name: "target", type: "text", description: "", required: false },
];

export const agentStep = (id: string, agent: string, outcomes = ["done"]) => ({
  id,
  kind: "agent",
  agent,
  instructions: `Do ${id}`,
  outcomes,
});

function node(random: Random, id: string, lower: readonly string[]) {
  if (lower.length > 0 && random.chance(0.45)) {
    const each = random.chance(0.4);
    return {
      id,
      kind: "workflow",
      shape: random.pick([...lower]),
      outcomes: ["done"],
      with: {
        list: { parameter: "list" },
        ...(each && { target: { item: true } }),
      },
      ...(each && {
        for_each: {
          over: { parameter: "list" },
          at_once: random.int(1, 3),
        },
      }),
    };
  }
  if (random.chance(0.12)) {
    const instructions = `Is ${id} right?`;
    return { id, kind: "human", instructions, outcomes: ["done"] };
  }
  const agent = random.chance(0.2)
    ? "$owner"
    : random.pick(["builder", "reviewer", "writer"]);
  return agentStep(id, agent);
}

/** A shape whose `workflow` steps nest the shapes `lower`. */
export function randomShape(random: Random, lower: readonly string[]): Drawn {
  const nodes: Record<string, unknown>[] = [];
  const edges: Drawn["edges"][number][] = [];
  const blocks = random.int(1, 3);
  let exits: string[] = [];
  let made = 0;
  for (let block = 0; block < blocks; block++) {
    const pair = exits.length === 1 && random.chance(0.35);
    const here = Array.from({ length: pair ? 2 : 1 }, () =>
      node(random, `n${made++}`, lower),
    );
    const [first] = here;
    const [before] = exits;
    // A step after one other step may send the work back to it.
    const loops =
      !pair &&
      exits.length === 1 &&
      first?.kind === "agent" &&
      random.chance(0.25);
    if (first && before && loops) {
      first.outcomes = ["done", "again"];
      edges.push({ from: first.id, to: before, on: "again", max_times: 2 });
    }
    // Side-by-side branches meet: the step waits for both, or for one.
    if (first && exits.length > 1) {
      Object.assign(first, { join: random.pick(["all", "some"]) });
    }
    for (const next of here) {
      nodes.push(next);
      for (const from of exits) {
        const looped = nodes.find((n) => n.id === from)?.outcomes;
        edges.push({ from, to: next.id, on: "done" });
        if (Array.isArray(looped) && looped.includes("again")) {
          edges.push({ from, to: next.id, on: "exhausted" });
        }
      }
    }
    exits = here.map((n) => n.id);
  }
  for (const from of exits) {
    edges.push({ from, to: "done", on: "done" });
    const looped = nodes.find((n) => n.id === from)?.outcomes;
    if (Array.isArray(looped) && looped.includes("again")) {
      edges.push({ from, to: "done", on: "exhausted" });
    }
  }
  nodes.push({ id: "done", kind: "end", name: "done", result: "success" });
  return { start: "n0", parameters: PARAMETERS, nodes, edges };
}

/** One more agent step between the shape's last steps and its end. */
export function longer(drawn: Drawn, id: string): Drawn {
  const joins = drawn.edges.filter((e) => e.to === "done").length > 1;
  const added = agentStep(id, "reviewer");
  return {
    ...drawn,
    nodes: [...drawn.nodes, joins ? { ...added, join: "all" } : added],
    edges: [
      ...drawn.edges.map((e) => (e.to === "done" ? { ...e, to: id } : e)),
      { from: id, to: "done", on: "done" },
    ],
  };
}
