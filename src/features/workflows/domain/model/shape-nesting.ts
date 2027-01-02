// What a shape that nests others is to them, and what it is to a graph that
// nests it. A graph names a nested shape as `shape-name.ts` reads it, from the
// scope of the shape that holds the graph.

import type { Graph, GraphOutput, ValueType } from "./graph.ts";
import { agentParameters, effortParameters } from "./graph-check-nested.ts";
import type { KnownShape } from "./graph-check-problem.ts";
import { outputOf } from "./graph-check-values.ts";
import type { ShapeScope, ShapeSummary } from "./shape.ts";
import { resolveShape } from "./shape-name.ts";

/** The names the `workflow` nodes of `graph` give, each once. */
export function nestedRefs(graph: Graph): readonly string[] {
  return [
    ...new Set(
      graph.nodes.flatMap((n) => (n.kind === "workflow" ? [n.shape] : [])),
    ),
  ];
}

/** The project whose names a shape of `scope` sees first. */
export function projectOfScope(scope: ShapeScope): string | null {
  return scope.startsWith("project:") ? scope.slice("project:".length) : null;
}

/**
 * The shape a node of `holder` means by `ref`. A default nests defaults only, so
 * that no shape of anyone else can stand in for one. The check of a graph asks
 * this, and so does the start of a run.
 */
export function resolveNested<S extends ShapeSummary>(
  ref: string,
  holder: Pick<ShapeSummary, "scope" | "origin">,
  shapes: readonly S[],
): { readonly shape: S } | { readonly problem: string } {
  const among =
    holder.origin.kind === "maorch"
      ? shapes.filter((s) => s.origin.kind === "maorch")
      : shapes;
  return resolveShape(ref, among, projectOfScope(holder.scope));
}

/** An output of any end; `json` when the ends disagree on its type. */
function outputsOf(graph: Graph): readonly GraphOutput[] {
  const types = new Map<string, ValueType>();
  for (const node of graph.nodes) {
    if (node.kind !== "end") continue;
    for (const output of node.outputs ?? []) {
      const type = outputOf(graph, output)?.type;
      if (!type) continue;
      const held = types.get(output.name);
      types.set(output.name, held && held !== type ? "json" : type);
    }
  }
  return [...types].map(([name, type]) => ({ name, type }));
}

/**
 * The shape `id` of `graph`, given what its nested shapes are. Its `nests` has
 * its own id too, which is how a graph that would contain itself is told: a
 * node names a shape, and `KnownParts.self` is an id.
 */
export function knownShapeOf(
  graph: Graph,
  id: string,
  nested: Readonly<Record<string, KnownShape>>,
): KnownShape {
  const below = nestedRefs(graph).map((ref) =>
    Object.hasOwn(nested, ref) ? nested[ref] : undefined,
  );
  return {
    parameters: graph.parameters ?? [],
    ends: [
      ...new Set(
        graph.nodes.flatMap((n) => (n.kind === "end" ? [n.name] : [])),
      ),
    ],
    outputs: outputsOf(graph),
    depth: Math.max(0, ...below.map((shape) => 1 + (shape?.depth ?? 0))),
    nests: [...new Set([id, ...below.flatMap((shape) => shape?.nests ?? [])])],
    agentParameters: agentParameters(graph, nested),
    effortParameters: effortParameters(graph, nested),
  };
}
