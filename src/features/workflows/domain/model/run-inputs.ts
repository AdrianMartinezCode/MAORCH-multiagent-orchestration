// What a node is given when it starts: its inputs and its instructions
// (docs/plan/workflow-graphs/semantics.md, "Outcomes and outputs" and "Nested
// workflows"). `run-items.ts` adds the item of a `for_each`.

import {
  type GraphInput,
  type GraphNode,
  type GraphParameter,
  type GraphValue,
  WithValue,
} from "./graph.ts";
import { outputValue, returnedExecutions, type WorkflowRun } from "./run.ts";
import { nestedParameters } from "./run-parameters.ts";
import {
  fillTemplate,
  type TemplateItem,
  templateReferences,
} from "./template.ts";

export type InputEntry = {
  /** The execution of the source it came from, 1 for the first. */
  readonly round: number;
  /** Absent when that execution returned nothing. */
  readonly value?: GraphValue;
};

/** Data that an agent or a person wrote: never instructions. */
export type NodeInput =
  | {
      readonly name: string;
      readonly node: string;
      readonly output: string;
      readonly rounds: "last" | "all";
      /** Empty while the source has not returned; at most one with `last`. */
      readonly entries: readonly InputEntry[];
    }
  | {
      readonly name: string;
      /** A parameter of the run that is data. */
      readonly parameter: string;
      readonly value?: GraphValue;
    }
  | {
      readonly name: string;
      /** The item of the node's `for_each`, whole. */
      readonly item: true;
      readonly value: GraphValue;
    };

function fromNode(
  run: WorkflowRun,
  name: string,
  { node, output, rounds = "last" }: GraphInput,
): NodeInput {
  const all = returnedExecutions(run).filter((e) => e.node === node);
  const entries = (rounds === "all" ? all : all.slice(-1)).map((e) => {
    const value = outputValue(e, output);
    return value === undefined
      ? { round: e.number }
      : { round: e.number, value };
  });
  return { name, node, output, rounds, entries };
}

/** The texts of `node` that may name parameters. */
function textsOf(node: GraphNode): readonly string[] {
  if (node.kind === "agent") {
    return [node.instructions, node.acceptance ?? ""];
  }
  return node.kind === "human" ? [node.instructions] : [];
}

/** The data parameters that the texts of `node` name. */
function dataNamed(run: WorkflowRun, node: GraphNode): readonly string[] {
  const named = new Set(textsOf(node).flatMap(templateReferences));
  return [...named].filter((name) => run.dataParameters.includes(name));
}

/** The inputs of a node that starts, and the outputs of an end. */
export function inputsOf(
  run: WorkflowRun,
  node: GraphNode,
): readonly NodeInput[] {
  if (node.kind === "end") {
    return (node.outputs ?? []).map((o) => fromNode(run, o.name, o));
  }
  const declared = (node.inputs ?? []).map((i) =>
    fromNode(run, `${i.node}.${i.output}`, i),
  );
  const parameters = dataNamed(run, node).map((name) => {
    const value = run.parameters[name];
    return value === undefined
      ? { name, parameter: name }
      : { name, parameter: name, value };
  });
  return [...declared, ...parameters];
}

/**
 * What `node` needs and has no value for: the engine holds it for its owner.
 * Inputs that are not optional, named as `inputsOf` names them, and for a
 * `workflow` node the parameters of `with` that `shape` requires. An item is
 * judged per item, so not here.
 */
export function missingInputs(
  run: WorkflowRun,
  node: GraphNode,
  shape: readonly GraphParameter[],
): readonly string[] {
  if (node.kind === "end") return [];
  const inputs = (node.inputs ?? [])
    .filter((i) => !i.optional)
    .map((i) => fromNode(run, `${i.node}.${i.output}`, i))
    .filter(
      (i) => "entries" in i && i.entries.every((e) => e.value === undefined),
    )
    .map((i) => i.name);
  if (node.kind !== "workflow") return inputs;
  const { values } = nestedParameters(run, node);
  const parameters = Object.entries(node.with ?? {})
    .filter(([name, value]) => {
      const wanted = shape.find((p) => p.name === name);
      return (
        wanted?.required &&
        wanted.default === undefined &&
        !("item" in WithValue.filling(value)) &&
        !Object.hasOwn(values, name)
      );
    })
    .map(([name]) => name);
  return [...inputs, ...parameters];
}

/** `text` with the parameters in, except those that are data. */
function filled(
  run: WorkflowRun,
  node: GraphNode,
  text: string,
  item?: TemplateItem,
): string {
  const places = dataNamed(run, node).map((name) => [
    name,
    `see the input \`${name}\``,
  ]);
  const values = { ...run.parameters, ...Object.fromEntries(places) };
  return fillTemplate(text, values, item);
}

export function instructionsOf(
  run: WorkflowRun,
  node: GraphNode,
  item?: TemplateItem,
): string {
  if (node.kind !== "agent" && node.kind !== "human") return "";
  return filled(run, node, node.instructions, item);
}

/** The acceptance criteria, filled like the instructions. */
export function acceptanceOf(
  run: WorkflowRun,
  node: GraphNode,
  item?: TemplateItem,
): string {
  if (node.kind !== "agent") return "";
  return filled(run, node, node.acceptance ?? "", item);
}
