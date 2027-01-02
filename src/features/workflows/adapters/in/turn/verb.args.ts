// What one action of the `workflow` tool declares: a new action is a file that
// exports one of these, and a line in `workflow.args.ts`.

import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";

/**
 * What a field holds; `graph` and `object` are an object, or the JSON of one in
 * a string; `amount` is a positive number.
 */
export type FieldType =
  | "text"
  | "count"
  | "amount"
  | "flag"
  | "graph"
  | "object";

export type Field = {
  readonly type: FieldType;
  readonly description: string;
  readonly required?: true;
};

/** The arguments, each field with its declared type. */
export type Values = {
  readonly query?: string;
  readonly shape?: string;
  readonly version?: number;
  readonly graph?: Record<string, unknown>;
  readonly persistent?: boolean;
  readonly scope?: string;
  readonly name?: string;
  readonly parameters?: Record<string, unknown>;
  readonly agents?: Record<string, unknown>;
  readonly budget_usd?: number;
  readonly workspace?: string;
  readonly run?: string;
  readonly node?: string;
  readonly item?: number;
  readonly execution?: number;
  readonly part?: number;
  readonly topic?: string;
  readonly decision?: string;
  readonly on?: string;
  readonly outputs?: Record<string, unknown>;
  readonly reason?: string;
};

/**
 * How far a call reaches, worked out in code: the rules read this. `approval`
 * is a run or a step that needs the human's approval.
 */
export type Reach = "read" | "ephemeral" | "project" | "wide" | "approval";

/** An agent names its own project `project`, never by key. */
export const scopeProblems = (scope: string | undefined): string[] =>
  scope === undefined || /^(project|global|plugin:[^:]+)$/.test(scope)
    ? []
    : ["`scope` must be `project`, `global` or `plugin:<id>`."];

/** A call as the gate sees it. */
export type Checked = {
  readonly reach: Reach;
  /** The whole content, which the key of an approval is made of. */
  readonly content?: Record<string, unknown>;
  /** What an approval shows the human. */
  readonly shown?: Record<string, unknown>;
  /** What the approval shows too, and the audit leaves out. */
  readonly whole?: Record<string, unknown>;
};

export type Verb = {
  readonly name: string;
  readonly fields: Readonly<Record<string, Field>>;
  /** Problems between fields. */
  readonly problems?: (values: Values) => readonly string[];
  /**
   * Before the gate, for a write: every check, nothing stored. An `error` is
   * the answer, and the gate is not asked.
   */
  readonly prepare?: (
    values: Values,
    ctx: ChainContext,
  ) => Prepare | Promise<Prepare>;
  /** `reach` is the one that the gate allowed. */
  readonly run: (
    values: Values,
    ctx: ChainContext,
    reach: Reach,
  ) => string | Promise<string>;
};

export type Prepare = Checked | { readonly error: string };
