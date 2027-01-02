// What a check of a graph says, and what it is checked against.

import type { GraphEdge, GraphOutput, GraphParameter } from "./graph.ts";

export type GraphProblem = {
  /** `node <id>`, `<from> -<on>-> <to>`, `parameter <name>` or `graph`. */
  readonly at: string;
  /** One sentence that an agent can act on. */
  readonly problem: string;
};

/** A shape that a `workflow` node may run. */
export type KnownShape = {
  readonly parameters: readonly GraphParameter[];
  /** The names of its ends. */
  readonly ends: readonly string[];
  readonly outputs: readonly GraphOutput[];
  /** Levels of workflows nested inside it: 0 when it nests none. */
  readonly depth: number;
  /** Every shape nested inside it, at any level. */
  readonly nests?: readonly string[];
  /** The parameters that choose the agent of a node, at any level. */
  readonly agentParameters: readonly string[];
  /** The parameters that choose the effort of a node, at any level. */
  readonly effortParameters: readonly string[];
};

/** What exists outside a graph. */
export type KnownParts = {
  /** The name the graph is stored under, if it has one. */
  readonly self?: string;
  readonly agents: readonly string[];
  readonly teams: readonly string[];
  /** The shapes a graph may nest, by name. */
  readonly shapes: Readonly<Record<string, KnownShape>>;
  /** Why a name that a graph gives cannot be nested. */
  readonly unusable?: Readonly<Record<string, string>>;
};

export const atNode = (id: string): string => `node ${id}`;

export const atEdge = (e: GraphEdge): string => `${e.from} -${e.on}-> ${e.to}`;

export const atParameter = (name: string): string => `parameter ${name}`;
