// What the use cases of shapes are given and answer.
// An `approved` request is one whose scope the gate has seen, or will see.
// (docs/plan/workflow-graphs/w2-store.md, "Use cases").

import type { Graph, GraphNode } from "./graph.ts";
import type { GraphProblem } from "./graph-check-problem.ts";
import type { ShapeSummary } from "./shape.ts";
import type { ShapeActor } from "./shape-access.ts";

/** Who asks for a write. */
export type ShapeRequester = {
  readonly actor: ShapeActor;
  /** The thread that asks is tainted. */
  readonly tainted: boolean;
  /** An agent may then choose a scope wider than its own project. */
  readonly approved?: boolean | undefined;
  /** The task it asks in. */
  readonly task?: string | undefined;
  /** The folder it works in: a plugin's agents count only inside its repo. */
  readonly workspace?: string | undefined;
};

export type ShapeTexts = {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly whenToUse: string;
  readonly notFor: string;
};

/** What a file or a call holds of a shape. */
export type ShapeDraft = ShapeTexts & { readonly graph: Graph };

/** A draft read from JSON, or why it does not read and the texts it has. */
export type ShapeDraftRead =
  | { readonly draft: ShapeDraft }
  | {
      readonly problems: readonly GraphProblem[];
      readonly texts: Partial<ShapeTexts>;
    };

/** A shape as a list shows it: what a caller needs to choose one. */
export type ShapeListing = Pick<
  ShapeSummary,
  | "id"
  | "name"
  | "scope"
  | "version"
  | "title"
  | "description"
  | "whenToUse"
  | "notFor"
  | "lifetime"
  | "status"
  | "origin"
> & {
  /** What a caller writes to name it. */
  readonly ref: string;
  /** Left out for a shape that no longer reads. */
  readonly parameters?: readonly string[];
  /** How the shape has been used. Only the human is told. */
  readonly use?: ShapeUse;
  /**
   * The nodes of its active version, counted by kind. Only for the human, and
   * left out for a shape that no longer reads.
   */
  readonly nodes?: Readonly<Partial<Record<GraphNode["kind"], number>>>;
};

/** The runs of a shape, and those of the shapes adapted from it. */
export type ShapeUse = {
  /** Runs of any of its own versions. */
  readonly runs: number;
  /** How many of those are open. */
  readonly open: number;
  /** Runs adapted from it. */
  readonly adapted: number;
  /** When the last run of either kind started; left out when none did. */
  readonly lastStartedAt?: string;
};

/** A version as the history of its shape shows it. */
export type ShapeVersion = Pick<ShapeSummary, "version" | "origin" | "madeBy">;

/** Every version of a shape, the newest first. */
export type ShapeHistory = {
  readonly ref: string;
  readonly id: string;
  /** The version in use; an open run keeps the one it started with. */
  readonly latest: number;
  readonly versions: readonly ShapeVersion[];
};

/** One version of a shape, its graph in the one JSON format. */
export type ShapeDetail = {
  readonly ref: string;
  readonly shape: ShapeSummary;
  readonly graph: Readonly<Record<string, unknown>>;
};
