import { describe, expect, it } from "vitest";
import {
  readGraph,
  writeGraph,
} from "../../../src/features/workflows/adapters/out/json/shape-json.mapper.ts";
import type { Condition } from "../../../src/features/workflows/domain/model/condition.ts";
import type {
  AgentNode,
  Graph,
  GraphEdge,
  GraphNode,
  GraphValue,
  ValueType,
  WithValue,
} from "../../../src/features/workflows/domain/model/graph.ts";
import { readValue } from "./support/shape-json.ts";

const hasUndefined = (value: unknown): boolean =>
  value === undefined ||
  (typeof value === "object" &&
    value !== null &&
    Object.values(value).some(hasUndefined));

/** A random graph that is well formed and mostly nonsense. */
function nonsense(seed: number): Graph {
  let state = seed;
  // mulberry32
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(...items: readonly T[]): T =>
    items[Math.floor(random() * items.length)] as T;
  const some = <T>(make: () => T, most = 3): T[] =>
    Array.from({ length: Math.floor(random() * (most + 1)) }, make);
  /** Each field is there about half the time, and absent otherwise. */
  const maybe = <T extends object>(
    fields: {
      [K in keyof T]: () => T[K];
    },
  ): Partial<T> =>
    Object.fromEntries(
      Object.entries(fields as Record<string, () => unknown>).flatMap(
        ([key, make]) => (random() < 0.5 ? [[key, make()]] : []),
      ),
    ) as Partial<T>;

  const name = () => pick("a", "b_c", "maxTimes", "constructor", "", "$owner");
  const flag = () => pick(true, false);
  const num = () => pick(0, 1, -2, 1.5, 99);
  const type = () =>
    pick<ValueType>("text", "number", "boolean", "list", "json");
  const data = (depth = 2): GraphValue =>
    pick<() => GraphValue>(
      name,
      num,
      flag,
      () => null,
      () => (depth ? some(() => data(depth - 1)) : []),
      () =>
        depth
          ? Object.fromEntries(
              some(() => [pick("k", "for_each", "maxRuns"), data(depth - 1)]),
            )
          : {},
    )();
  const param = () => ({ parameter: name() });
  const out = () => ({ node: name(), output: name() });
  const ref = () => (flag() ? param() : out());
  const condition = (depth = 2): Condition =>
    pick<() => Condition>(
      () => ({
        op: pick("eq", "ne"),
        ref: ref(),
        value: pick<() => string | number>(name, num)(),
      }),
      () => ({ op: pick("gt", "gte", "lt", "lte"), ref: ref(), value: num() }),
      () => ({ op: "in", ref: ref(), value: some(name) }),
      () => ({ op: "empty", ref: ref() }),
      ...(depth
        ? [
            () => ({ all: some(() => condition(depth - 1)) }),
            () => ({ any: some(() => condition(depth - 1)) }),
            () => ({ not: condition(depth - 1) }),
          ]
        : []),
    )();
  const input = () => ({
    ...out(),
    ...maybe({ optional: flag, rounds: () => pick("last", "all") }),
  });
  const output = () => ({ name: name(), type: type() });
  const forEach = () => ({
    over: ref(),
    ...maybe({ max: num, atOnce: num, allowFailedItems: flag }),
  });
  const withValue = (): WithValue =>
    pick<() => WithValue>(data, param, out, () => ({
      item: pick<true | string>(true, name()),
    }))();
  const docs = () => some(name);

  const node = (): GraphNode => {
    const id = name();
    const shared = maybe({
      join: () => pick("all", "some"),
      maxRuns: num,
      tags: () => some(() => pick("writes", "checks")),
    });
    const common = { retry: num, budgetUsd: num, timeout: num };
    return pick<() => GraphNode>(
      () => ({
        id,
        kind: "agent",
        agent: pick<() => AgentNode["agent"]>(name, param, () => some(name))(),
        instructions: name(),
        outcomes: some(name),
        ...shared,
        ...maybe({
          inputs: () => some(input),
          outputs: () => some(output),
          acceptance: name,
          context: () =>
            pick<NonNullable<AgentNode["context"]>>("fresh", {
              sameAs: name(),
            }),
          forEach,
          effort: () =>
            pick<NonNullable<AgentNode["effort"]>>(
              "low",
              "medium",
              "high",
              param(),
            ),
          documents: docs,
          ...common,
        }),
      }),
      () => ({
        id,
        kind: "human",
        instructions: name(),
        outcomes: some(name),
        ...shared,
        ...maybe({
          inputs: () => some(input),
          multiple: flag,
          documents: docs,
        }),
      }),
      () => ({
        id,
        kind: "workflow",
        shape: name(),
        outcomes: some(name),
        ...shared,
        ...maybe({
          with: () =>
            Object.fromEntries(some(() => [name(), withValue()] as const)),
          inputs: () => some(input),
          outputs: () => some(output),
          forEach,
          ...common,
        }),
      }),
      () => ({
        id,
        kind: "end",
        name: name(),
        result: pick("success", "failed", "stopped"),
        ...maybe({
          outputs: () => some(() => ({ name: name(), ...input() })),
        }),
      }),
    )();
  };

  const edge = (): GraphEdge => ({
    from: name(),
    to: name(),
    on: name(),
    ...maybe({ when: condition, else: flag, maxTimes: num, output: name }),
  });

  return {
    start: name(),
    nodes: some(node, 5),
    edges: some(edge, 5),
    ...maybe({
      parameters: () =>
        some(() => ({
          name: name(),
          type: type(),
          description: name(),
          required: flag(),
          ...maybe({ default: data, allowed: () => some(data) }),
        })),
      limits: () => maybe({ maxExecutions: num, budgetUsd: num, hours: num }),
      documents: () => some(() => ({ name: name(), text: name() })),
      policies: () => some(() => "check_writes" as const, 1),
    }),
  };
}

describe("random graphs", () => {
  it("are the same after being written and read again", () => {
    for (let seed = 1; seed <= 400; seed++) {
      const graph = nonsense(seed);
      const text = JSON.stringify(writeGraph(graph));

      const again = readValue(readGraph(JSON.parse(text)));

      // Not toStrictEqual: it compares `.constructor`, which is a `with` key here.
      expect(again, `seed ${seed}`).toEqual(graph);
      expect(hasUndefined(again), `seed ${seed}`).toBe(false);
      expect(JSON.stringify(writeGraph(again)), `seed ${seed}`).toBe(text);
    }
  });
});
