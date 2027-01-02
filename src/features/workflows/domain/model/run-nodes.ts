// What the nodes of a graph need at the start of a run: the shapes they nest,
// fixed to their versions, the agents chosen for them, and every agent that
// may be asked to work.

import { type AgentNode, type Graph, OWNER, WithValue } from "./graph.ts";
import {
  atNode,
  type GraphProblem,
  type KnownShape,
} from "./graph-check-problem.ts";
import type { RunValues } from "./run.ts";
import type { Shape, ShapeSummary, ShapeVersionRef } from "./shape.ts";
import { knownShapeOf, nestedRefs, resolveNested } from "./shape-nesting.ts";

export type NestedShape = {
  /** The node's `ref`, after those of the shapes it is nested in: `a/b`. */
  readonly key: string;
  readonly ref: string;
  readonly shape: Shape;
  readonly nested: readonly NestedShape[];
};

/**
 * The shapes that `graph` nests, at any level. One that cannot be resolved or
 * read is left out: the check of the graph tells of it.
 */
export function nestedShapes(
  graph: Graph,
  holder: Pick<ShapeSummary, "scope" | "origin">,
  visible: readonly ShapeSummary[],
  read: (id: string) => Shape | null,
  prefix = "",
  above: ReadonlySet<string> = new Set(),
): readonly NestedShape[] {
  return nestedRefs(graph).flatMap((ref) => {
    const found = resolveNested(ref, holder, visible);
    if (!("shape" in found) || above.has(found.shape.id)) return [];
    const shape = read(found.shape.id);
    if (!shape) return [];
    const key = `${prefix}${ref}`;
    const nested = nestedShapes(
      shape.graph,
      shape,
      visible,
      read,
      `${key}/`,
      new Set([...above, shape.id]),
    );
    return [{ key, ref, shape, nested }];
  });
}

/** The nested shapes of `graph` in the versions that were fixed for a run. */
export function fixedShapes(
  graph: Graph,
  versions: Readonly<Record<string, ShapeVersionRef>>,
  read: (ref: ShapeVersionRef) => Shape | null,
  prefix = "",
): readonly NestedShape[] {
  return nestedRefs(graph).flatMap((ref) => {
    const key = `${prefix}${ref}`;
    const found = versions[key];
    const shape = found && read(found);
    if (!shape) return [];
    const nested = fixedShapes(shape.graph, versions, read, `${key}/`);
    return [{ key, ref, shape, nested }];
  });
}

/**
 * The nested shapes of a revised `graph`: a name that a node of the run already
 * gave, and still gives, keeps the version the run uses, with all below it; any
 * other takes the `latest`. A run holds one version for each name in a graph.
 */
export function keptNested(
  before: { readonly graph: Graph; readonly nested: readonly NestedShape[] },
  graph: Graph,
  latest: readonly NestedShape[],
): readonly NestedShape[] {
  const gives = (of: Graph, id: string, ref: string) =>
    of.nodes.some(
      (n) => n.id === id && n.kind === "workflow" && n.shape === ref,
    );
  return nestedRefs(graph).flatMap((ref) => {
    const stays = graph.nodes.some(
      (n) => gives(graph, n.id, ref) && gives(before.graph, n.id, ref),
    );
    const held = stays ? before.nested.find((n) => n.ref === ref) : undefined;
    const found = held ?? latest.find((n) => n.ref === ref);
    return found ? [found] : [];
  });
}

export const everyNested = (
  nested: readonly NestedShape[],
): readonly NestedShape[] =>
  nested.flatMap((n) => [n, ...everyNested(n.nested)]);

export const nestedVersions = (
  nested: readonly NestedShape[],
): Readonly<Record<string, ShapeVersionRef>> =>
  Object.fromEntries(
    everyNested(nested).map(({ key, shape }) => [
      key,
      { id: shape.id, version: shape.version },
    ]),
  );

/** What the check of the values needs of the nested shapes, by `ref`. */
export function knownShapes(
  nested: readonly NestedShape[],
): Readonly<Record<string, KnownShape>> {
  return Object.fromEntries(
    nested.map((n) => [
      n.ref,
      knownShapeOf(n.shape.graph, n.shape.id, knownShapes(n.nested)),
    ]),
  );
}

const listOf = (node: AgentNode): readonly string[] | undefined =>
  Array.isArray(node.agent) ? (node.agent as readonly string[]) : undefined;

/** The graph with one agent in place of each list, and what was chosen wrong. */
export function chooseAgents(
  graph: Graph,
  chosen: Readonly<Record<string, string>>,
): {
  readonly graph: Graph;
  readonly problems: readonly GraphProblem[];
} {
  const problems = Object.entries(chosen).flatMap(([id, agent]) => {
    const node = graph.nodes.find((n) => n.id === id);
    const list = node?.kind === "agent" ? listOf(node) : undefined;
    const at = `agents.${id}`;
    if (!list) {
      const problem = `\`${id}\` is no node that lists agents; leave it out.`;
      return [{ at, problem }];
    }
    if (list.includes(agent)) return [];
    const problem = `\`${agent}\` is not listed by \`${id}\`; use one of ${list.join(", ")}.`;
    return [{ at, problem }];
  });
  const nodes = graph.nodes.map((node) => {
    if (node.kind !== "agent") return node;
    const list = listOf(node);
    if (!list) return node;
    const asked = Object.hasOwn(chosen, node.id) ? chosen[node.id] : undefined;
    const agent = asked && list.includes(asked) ? asked : list[0];
    return agent === undefined ? node : { ...node, agent };
  });
  return { graph: { ...graph, nodes }, problems };
}

/** What a parameter may hold once its graph runs. */
type Possible = Readonly<Record<string, readonly unknown[]>>;

/**
 * Every agent and team a node may give work to, with the nodes that do, nested
 * shapes included. A parameter filled by a result may be any of its `allowed`.
 */
export function agentTargets(
  graph: Graph,
  values: RunValues,
  nested: readonly NestedShape[],
): ReadonlyMap<string, readonly string[]> {
  const targets = new Map<string, Set<string>>();

  const walk = (
    of: Graph,
    possible: Possible,
    below: readonly NestedShape[],
    prefix: string,
  ): void => {
    for (const node of of.nodes) {
      const id = `${prefix}${node.id}`;
      if (node.kind === "agent") {
        const { agent } = node;
        const named =
          typeof agent === "string"
            ? [agent]
            : "parameter" in agent
              ? (possible[agent.parameter] ?? [])
              : agent.slice(0, 1);
        for (const target of named) {
          if (typeof target !== "string" || target === OWNER) continue;
          const at = targets.get(target) ?? new Set();
          targets.set(target, at.add(atNode(id)));
        }
      }
      if (node.kind !== "workflow") continue;
      const child = below.find((n) => n.ref === node.shape);
      if (!child) continue;
      const given = (child.shape.graph.parameters ?? []).map((parameter) => {
        const filled = node.with?.[parameter.name];
        const fallback =
          parameter.default === undefined ? [] : [parameter.default];
        if (filled === undefined) return [parameter.name, fallback];
        const filling = WithValue.filling(filled);
        if ("fixed" in filling) return [parameter.name, [filling.fixed]];
        if ("parameter" in filling) {
          const held = possible[filling.parameter.parameter];
          return [parameter.name, held ?? fallback];
        }
        return [parameter.name, parameter.allowed ?? []];
      });
      walk(
        child.shape.graph,
        Object.fromEntries(given),
        child.nested,
        `${id}/`,
      );
    }
  };

  const top = Object.entries(values).map(([name, value]) => [name, [value]]);
  walk(graph, Object.fromEntries(top), nested, "");
  return new Map([...targets].map(([target, at]) => [target, [...at]]));
}
