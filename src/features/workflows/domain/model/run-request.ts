// What `start-run` is given and answers (docs/plan/workflow-graphs/w4-engine.md,
// "Use cases").

import type { GraphProblem } from "./graph-check-problem.ts";
import type { StoredRun } from "./stored-run.ts";

/** An agent in a task. */
export type RunRequester = {
  readonly agent: string;
  readonly task: string;
  /** The project whose shapes it sees by name. */
  readonly project: string | null;
};

/** Where the graph of a run comes from. */
export type RunSource =
  /** A stored shape, its latest version unless one is named. */
  | {
      readonly kind: "shape";
      readonly ref: string;
      readonly version?: number;
    }
  /** The texts of a stored shape with another graph, as JSON. */
  | {
      readonly kind: "changed";
      readonly ref: string;
      readonly version?: number;
      readonly graph: Readonly<Record<string, unknown>>;
    }
  /** A new shape as JSON: its texts and its graph. */
  | { readonly kind: "drawn"; readonly content: unknown };

export type StartAnswer =
  | { readonly kind: "started"; readonly run: StoredRun }
  /** Every problem at once. Nothing was stored. */
  | { readonly kind: "refused"; readonly problems: readonly GraphProblem[] }
  /** Nothing was stored: start again with the approval. */
  | {
      readonly kind: "approval";
      /** In words for a human. */
      readonly reason: string;
      /** What the run may spend. */
      readonly usd: number;
      readonly agents: readonly string[];
    };
