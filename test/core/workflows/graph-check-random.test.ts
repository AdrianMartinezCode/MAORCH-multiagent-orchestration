import { describe, expect, it } from "vitest";
import type {
  Graph,
  GraphEdge,
  GraphNode,
  ValueType,
} from "../../../src/features/workflows/domain/model/graph.ts";
import {
  checkGraph,
  type KnownParts,
} from "../../../src/features/workflows/domain/model/graph-check.ts";
import { known } from "./support/graphs.ts";

const parts: KnownParts = {
  ...known,
  self: "me",
  shapes: {
    sub: {
      parameters: [
        { name: "p", type: "text", description: "", required: true },
      ],
      ends: ["done", "again"],
      outputs: [{ name: "x", type: "list" }],
      depth: 3,
      nests: ["me"],
      agentParameters: [],
      effortParameters: [],
    },
  },
};

/** A random graph that is well typed and mostly nonsense. */
function nonsense(seed: number): Graph {
  let state = seed;
  // mulberry32
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(items: readonly [T, ...T[]]): T =>
    items[Math.floor(random() * items.length)] ?? items[0];
  const maybe = <T>(value: () => T): T | undefined =>
    random() < 0.3 ? value() : undefined;
  const some = <T>(most: number, make: () => T): T[] =>
    Array.from({ length: Math.floor(random() * (most + 1)) }, make);

  const id = () =>
    pick(["a", "b", "c", "d", "e", "$owner", "ghost", "", "constructor"]);
  const name = () => pick(["p", "x", "a b", "constructor", "results"]);
  const type = (): ValueType =>
    pick(["text", "number", "boolean", "list", "json"]);
  const outcome = () =>
    pick(["done", "again", "error", "exhausted", "unchanged"]);
  const ref = () =>
    random() < 0.5 ? { parameter: name() } : { node: id(), output: name() };
  const value = () =>
    pick<() => unknown>([
      () => "x",
      () => 1,
      () => null,
      () => [1],
      ref,
      () => ({ item: true }),
      () => ({ item: "f" }),
    ])();

  const node = (): GraphNode => {
    const base = {
      id: id(),
      join: maybe(() => pick(["all", "some"])),
      maxRuns: maybe(() => pick([0, 3, 11])),
      tags: maybe(() => some(2, () => pick(["writes", "checks"]))),
    };
    const work = {
      instructions: pick(["", "{{p}}", "{{nope}}", "{{a.b}}", "{{"]),
      inputs: maybe(() => some(2, () => ({ node: id(), output: name() }))),
      outcomes: some(3, outcome),
      outputs: maybe(() => some(2, () => ({ name: name(), type: type() }))),
      forEach: maybe(() => ({ over: ref(), max: pick([1, 21]) })),
      documents: maybe(() => [name()]),
    };
    const made = pick<() => object>([
      () => ({
        ...base,
        ...work,
        kind: "agent",
        agent: pick(["builder", "$owner", "nobody"]),
        context: maybe(() => ({ sameAs: id() })),
      }),
      () => ({ ...base, ...work, kind: "human" }),
      () => ({
        ...base,
        ...work,
        kind: "workflow",
        shape: pick(["sub", "me", "ghost", "constructor"]),
        with: maybe(() => ({ [name()]: value() })),
      }),
      () => ({ id: base.id, kind: "end", name: name(), result: "success" }),
    ])();
    return made as GraphNode;
  };

  const edge = (): GraphEdge =>
    ({
      from: id(),
      to: id(),
      on: outcome(),
      when: maybe(() => ({ op: "empty", ref: ref() })),
      else: maybe(() => true),
      maxTimes: maybe(() => pick([0, 2, 11])),
      output: maybe(name),
    }) as GraphEdge;

  return {
    start: id(),
    nodes: some(8, node),
    edges: some(14, edge),
    parameters: some(3, () => ({
      name: name(),
      type: type(),
      description: "",
      required: random() < 0.5,
    })),
    policies: random() < 0.5 ? ["check_writes"] : [],
  };
}

describe("checkGraph of random nonsense", () => {
  it("never throws, and every problem says where and what", () => {
    for (let seed = 1; seed <= 500; seed++) {
      const graph = nonsense(seed);
      let found: ReturnType<typeof checkGraph>;
      try {
        found = checkGraph(graph, parts);
      } catch (error) {
        throw new Error(`seed ${seed}: ${String(error)}`);
      }
      for (const problem of found) {
        expect(typeof problem.at, `seed ${seed}`).toBe("string");
        expect(typeof problem.problem, `seed ${seed}`).toBe("string");
      }
    }
  });
});
