// The MAORCH defaults: a file per shape, beside the code, that fills the store
// (docs/plan/workflow-graphs/w2-store.md, "Defaults").

import type { GraphProblem } from "./graph-check-problem.ts";
import type { ShapeDraft } from "./shape-request.ts";

/** One default file, read or broken. `name` is the file's, without `.json`. */
export type DefaultShapeFile =
  | {
      readonly name: string;
      /** The server itself starts it: no switch turns it off. */
      readonly system: boolean;
      readonly draft: ShapeDraft;
    }
  | {
      readonly name: string;
      /** The name the shape in it gives, when that is another. */
      readonly declared?: string;
      readonly problems: readonly GraphProblem[];
    };

export type DefaultChange =
  | "added"
  | "new version"
  | "archived"
  | "restored"
  | "system on"
  | "system off";

/** A default as the store has it after a sync, and what the sync did to it. */
export type DefaultResult = {
  readonly name: string;
  readonly version: number;
  readonly status: "active" | "archived";
  readonly system: boolean;
  /** Empty when nothing changed. */
  readonly changes: readonly DefaultChange[];
  /** The `system` defaults that nest it, at any level, and so keep it on. */
  readonly neededBy?: readonly string[];
  /** It is on, but archived because of this default it nests. */
  readonly offFor?: string;
};

/** A default as it is now, which `list-default-shapes` answers. */
export type DefaultState = {
  readonly name: string;
  /** `missing`: not in the store. */
  readonly status: "active" | "archived" | "missing";
  readonly version: number | null;
  readonly system: boolean;
  /** The human's setting, whatever `system` says. */
  readonly switchedOn: boolean;
  readonly neededBy: readonly string[];
  /** A nested default that is not active, when this one is not either. */
  readonly offFor: string | null;
};

/** Something a sync could not do, or a shape of the user that it broke. */
export type DefaultProblem = {
  /** The default's, or the user's shape's. */
  readonly name: string;
  readonly problem: string;
};

export type DefaultSync = {
  /** By name. One that is not in the store is only among the problems. */
  readonly defaults: readonly DefaultResult[];
  readonly problems: readonly DefaultProblem[];
};

export type DefaultSwitched = {
  /** Null for all of them. */
  readonly name: string | null;
  readonly on: boolean;
  /** Switching all: those that keep a setting of their own that says otherwise. */
  readonly kept: readonly { readonly name: string; readonly on: boolean }[];
  /** Switching off: the `system` ones it named, which stay active. */
  readonly system: readonly string[];
  readonly sync: DefaultSync;
};
