// What `start-run` is given and answers (docs/plan/workflow-graphs/w4-engine.md,
// "Use cases").

import type { GraphValue } from "./graph.ts";
import type { GraphProblem } from "./graph-check-problem.ts";
import type { RunValues } from "./run.ts";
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

/** What `revise-run` changes: what is left out stays as it is. */
export type RunRevision = {
  /** The whole new graph, as JSON. */
  readonly graph?: Readonly<Record<string, unknown>>;
  /** Values for parameters that have none; a value the run has stays. */
  readonly parameters?: Readonly<Record<string, GraphValue>>;
  readonly budgetUsd?: number;
  readonly reason: string;
};

/** A graph as JSON, and the shapes that it nests. */
export type ShownGraph = {
  readonly graph: Readonly<Record<string, unknown>>;
  readonly nested: readonly {
    readonly key: string;
    readonly id: string;
    readonly version: number;
    readonly graph: Readonly<Record<string, unknown>>;
  }[];
};

/** What a revision was checked against, and what it changes. */
export type RevisionSeen = {
  readonly title: string;
  /** The revision of the run that was checked. */
  readonly revision: number;
  /** Absent for a run with no budget of its own. */
  readonly budgetUsd: { readonly before?: number; readonly after?: number };
  readonly before: ShownGraph;
  readonly after: ShownGraph;
};

export type ReviseAnswer =
  | {
      readonly kind: "revised";
      readonly run: StoredRun;
      readonly seen: RevisionSeen;
    }
  /** Every problem at once. The run goes on as it is. */
  | { readonly kind: "refused"; readonly problems: readonly GraphProblem[] }
  /** The run goes on as it is: revise again with the approval. */
  | {
      readonly kind: "approval";
      /** In words for a human. */
      readonly reason: string;
      /** What the run may spend. */
      readonly usd: number;
      readonly seen: RevisionSeen;
    }
  /** A dry run that would revise. */
  | { readonly kind: "checked"; readonly seen: RevisionSeen };

export type StartAnswer =
  | {
      readonly kind: "started";
      readonly run: StoredRun;
      /** The task that the start opened for the run, outside a task. */
      readonly task?: string;
      /** The repo of that task, when the start named one. */
      readonly workspace?: string;
      /**
       * A start of the server: the first step, which no message carries yet.
       * Whoever words it records the message that does.
       */
      readonly opening?: {
        readonly body: string;
        delivered(messageId: string): void;
      };
    }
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
      /** What the human is shown: all that the run would do. */
      readonly title: string;
      /** Of the stored shape that was checked; absent for a drawn graph. */
      readonly version?: number;
      /** The repo the start named, resolved to its top. */
      readonly workspace?: string;
      readonly parameters: RunValues;
      /** As JSON, with the chosen agents. */
      readonly graph: Readonly<Record<string, unknown>>;
      readonly nested: readonly {
        readonly key: string;
        readonly id: string;
        readonly version: number;
        readonly graph: Readonly<Record<string, unknown>>;
      }[];
    }
  /** A dry run that would start. */
  | { readonly kind: "checked" }
  /** The message already opened a task: one message opens one. */
  | {
      readonly kind: "opened-before";
      readonly task: string;
      readonly run?: string;
    };
