// What the use cases of shapes are given and answer.
// An `approved` request is one whose scope the gate has seen, or will see.
// (docs/plan/workflow-graphs/w2-store.md, "Use cases").

import type { Graph } from "./graph.ts";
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
};

/** One version of a shape, its graph in the one JSON format. */
export type ShapeDetail = {
  readonly ref: string;
  readonly shape: ShapeSummary;
  readonly graph: Readonly<Record<string, unknown>>;
};
