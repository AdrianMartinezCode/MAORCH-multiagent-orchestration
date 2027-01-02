// What one action of the `workflow` tool declares: a new action is a file that
// exports one of these, and a line in `workflow.args.ts`.

import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";

/** What a field holds; `graph` is an object, or the JSON of one in a string. */
export type FieldType = "text" | "count" | "flag" | "graph";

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
};

/** How far a call reaches, worked out in code: the rules read this. */
export type Reach = "read" | "ephemeral" | "project" | "wide";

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
  /** Before the gate, for a write: every check, nothing stored. */
  readonly prepare?: (values: Values, ctx: ChainContext) => Checked;
  readonly run: (values: Values, ctx: ChainContext) => string;
};
