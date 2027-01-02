// A workflow as a graph of nodes and edges, stored as data
// (docs/plan/workflow-graphs/semantics.md). Names here are camelCase; where the
// JSON that agents write differs, the field says so.

import type { Effort } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { Condition } from "./condition.ts";

/** The run's owner, as the agent of a node or the `to` of an edge. */
export const OWNER = "$owner";

/** What takes an edge besides an outcome, so no node may name an outcome so. */
export const RESERVED_OUTCOMES = ["error", "exhausted", "unchanged"] as const;

export const GRAPH_CAPS = {
  /** Nodes in a graph. */
  nodes: 40,
  /** Edges in a graph: with `outcomes`, what keeps a check quick. */
  edges: 200,
  /** Outcomes of a node. */
  outcomes: 10,
  /** `retry` of a node. */
  retries: 3,
  /** `max_times` of a loop edge. */
  maxTimes: 10,
  /** `max_runs` of a node. */
  maxRuns: 10,
  /** Node executions in a run, nested ones and retries included. */
  executions: 100,
  /** Items of a `for_each`. */
  forEachItems: 20,
  /** Revisions of a run. */
  revisions: 10,
  /** Runs started by one task. */
  runsPerTask: 5,
  /** Size of one output. */
  outputBytes: 16 * 1024,
  /** Nested workflows inside one another. */
  nestingDepth: 3,
} as const;

export type ValueType = "text" | "number" | "boolean" | "list" | "json";

export type GraphValue =
  | string
  | number
  | boolean
  | null
  | readonly GraphValue[]
  | { readonly [key: string]: GraphValue };

export type ParameterRef = { readonly parameter: string };

export type OutputRef = { readonly node: string; readonly output: string };

/** The item of the node's `for_each`, whole or one field of it. */
export type ItemRef = { readonly item: true | string };

/** What fills a parameter of a nested shape: a fixed value or a reference. */
export type WithValue = GraphValue | ParameterRef | OutputRef | ItemRef;

/** What a value of `with` turns out to be. */
export type Filling =
  | { readonly parameter: ParameterRef }
  | { readonly output: OutputRef }
  | { readonly item: ItemRef }
  | { readonly fixed: GraphValue };

export const WithValue = {
  /** An object with just the keys of a reference is one; the rest is fixed. */
  filling(value: WithValue): Filling {
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      const object = value as Readonly<Record<string, unknown>>;
      const { parameter, node, output, item } = object;
      const keys = Object.keys(object).length;
      if (keys === 1 && typeof parameter === "string") {
        return { parameter: { parameter } };
      }
      if (
        keys === 2 &&
        typeof node === "string" &&
        typeof output === "string"
      ) {
        return { output: { node, output } };
      }
      if (keys === 1 && (item === true || typeof item === "string")) {
        return { item: { item } };
      }
    }
    return { fixed: value as GraphValue };
  },
  /** An object with a field of a reference that is not exactly one. */
  nearlyReference(value: WithValue): boolean {
    return (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      ["parameter", "node", "output", "item"].some((key) =>
        Object.hasOwn(value, key),
      ) &&
      "fixed" in WithValue.filling(value)
    );
  },
};

export type GraphParameter = {
  readonly name: string;
  readonly type: ValueType;
  readonly description: string;
  readonly required: boolean;
  readonly default?: GraphValue;
  readonly allowed?: readonly GraphValue[];
  /** JSON `min_items`: the fewest items of a `list` value. */
  readonly minItems?: number;
};

export type GraphOutput = { readonly name: string; readonly type: ValueType };

export type GraphInput = OutputRef & {
  readonly optional?: boolean;
  /** `all` gives one entry per execution; the default is the last one. */
  readonly rounds?: "last" | "all";
};

export type ForEach = {
  /** The list to run over. */
  readonly over: ParameterRef | OutputRef;
  readonly max?: number;
  /** JSON `at_once`. */
  readonly atOnce?: number;
  /** JSON `allow_failed_items`. */
  readonly allowFailedItems?: boolean;
};

export const ForEach = {
  /** The most items that run: `max`, within the cap. */
  maxOf(forEach: ForEach): number {
    return Math.min(
      forEach.max ?? GRAPH_CAPS.forEachItems,
      GRAPH_CAPS.forEachItems,
    );
  },
  /** How many items run side by side: one unless `at_once` says more. */
  atOnceOf(forEach: ForEach): number {
    return Math.min(forEach.atOnce ?? 1, GRAPH_CAPS.forEachItems);
  },
};

export type GraphNodeBase = {
  readonly id: string;
  readonly join?: "all" | "some";
  /** JSON `max_runs`. */
  readonly maxRuns?: number;
  readonly tags?: readonly ("writes" | "checks")[];
};

export type AgentNode = GraphNodeBase & {
  readonly kind: "agent";
  /** An agent or team, `$owner`, a parameter, or a list to choose from. */
  readonly agent: string | ParameterRef | readonly string[];
  readonly instructions: string;
  readonly inputs?: readonly GraphInput[];
  /** From best to worst. */
  readonly outcomes: readonly string[];
  readonly outputs?: readonly GraphOutput[];
  readonly acceptance?: string;
  /** JSON `same_as` inside `context`. */
  readonly context?: "fresh" | { readonly sameAs: string };
  /** JSON `for_each`. */
  readonly forEach?: ForEach;
  readonly retry?: number;
  /** JSON `budget_usd`. */
  readonly budgetUsd?: number;
  /** Minutes. */
  readonly timeout?: number;
  readonly effort?: Effort | ParameterRef;
  /** Names of the graph's documents that this node attaches. */
  readonly documents?: readonly string[];
};

export type HumanNode = GraphNodeBase & {
  readonly kind: "human";
  /** The question. */
  readonly instructions: string;
  readonly inputs?: readonly GraphInput[];
  /** The options, from best to worst. */
  readonly outcomes: readonly string[];
  /** Several options may be picked. */
  readonly multiple?: boolean;
  /**
   * Who is asked: `caller`, the default, is the caller of the owner's task
   * when there is one; `human` is always the human.
   */
  readonly asks?: "caller" | "human";
  readonly documents?: readonly string[];
};

export type WorkflowNode = GraphNodeBase & {
  readonly kind: "workflow";
  /** The shape it runs. */
  readonly shape: string;
  /** The shape's parameters, by name. */
  readonly with?: Readonly<Record<string, WithValue>>;
  readonly inputs?: readonly GraphInput[];
  /** Names of the shape's ends, from best to worst. */
  readonly outcomes: readonly string[];
  readonly outputs?: readonly GraphOutput[];
  /** JSON `for_each`. */
  readonly forEach?: ForEach;
  readonly retry?: number;
  /** JSON `budget_usd`. */
  readonly budgetUsd?: number;
  /** Minutes. */
  readonly timeout?: number;
};

/** An end is always `join: some`, so it has no `join`. */
export type EndNode = {
  readonly id: string;
  readonly kind: "end";
  readonly name: string;
  readonly result: "success" | "failed" | "stopped";
  readonly outputs?: readonly (GraphInput & { readonly name: string })[];
};

export type GraphNode = AgentNode | HumanNode | WorkflowNode | EndNode;

export const GraphNode = {
  /**
   * The outputs a node returns, which a condition or an input may name. With a
   * `for_each`, the node returns lists over its items instead of its declared
   * outputs.
   */
  outputsOf(node: GraphNode): readonly GraphOutput[] {
    if (node.kind === "end") return [];
    if (node.kind === "human") {
      const text: GraphOutput = { name: "text", type: "text" };
      return node.multiple ? [text, { name: "choices", type: "list" }] : [text];
    }
    if (!node.forEach) return node.outputs ?? [];
    const lists = ["results", "left_out"];
    if (node.forEach.allowFailedItems) lists.push("failed_items");
    return lists.map((name) => ({ name, type: "list" }));
  },
};

export type GraphEdge = {
  readonly from: string;
  /** A node, or `$owner`. */
  readonly to: string;
  /** An outcome of `from`, `error`, `exhausted` or `unchanged`. */
  readonly on: string;
  readonly when?: Condition;
  readonly else?: boolean;
  /** JSON `max_times`. An edge that has it is a loop edge. */
  readonly maxTimes?: number;
  /** The `list` output that an `unchanged` edge compares. */
  readonly output?: string;
};

/** The limits of a whole run. */
export type GraphLimits = {
  /** JSON `max_executions`. */
  readonly maxExecutions?: number;
  /** JSON `budget_usd`. */
  readonly budgetUsd?: number;
  readonly hours?: number;
};

/** Named markdown that nodes attach. */
export type GraphDocument = { readonly name: string; readonly text: string };

export type Graph = {
  readonly start: string;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly parameters?: readonly GraphParameter[];
  readonly limits?: GraphLimits;
  readonly documents?: readonly GraphDocument[];
  readonly policies?: readonly "check_writes"[];
};
