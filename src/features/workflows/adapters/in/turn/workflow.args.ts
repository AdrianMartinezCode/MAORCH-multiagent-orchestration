// The reader of the `workflow` tool's arguments: every problem at once, so a
// model that guesses learns from one answer.

import { CANCEL } from "./cancel.args.ts";
import { CHECK } from "./check.args.ts";
import { DECIDE } from "./decide.args.ts";
import { DEFINE } from "./define.args.ts";
import { GET } from "./get.args.ts";
import { HELP } from "./help.args.ts";
import { LIST } from "./list.args.ts";
import { PERSIST } from "./persist.args.ts";
import { REVISE } from "./revise.args.ts";
import { START } from "./start.args.ts";
import { STATUS } from "./status.args.ts";
import type { FieldType, Values, Verb } from "./verb.args.ts";

export const VERBS: readonly Verb[] = [
  HELP,
  LIST,
  GET,
  CHECK,
  DEFINE,
  PERSIST,
  START,
  STATUS,
  REVISE,
  DECIDE,
  CANCEL,
];

export type WorkflowCall = Values & { readonly action: string };

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function parsed(text: unknown): unknown {
  if (typeof text !== "string") return text;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const TYPES: Record<
  FieldType,
  { expected: string; read: (v: unknown) => unknown }
> = {
  text: {
    expected: "a non-empty string",
    read: (v) => (typeof v === "string" && v.trim() ? v.trim() : undefined),
  },
  count: {
    expected: "a whole number, 1 or more",
    read: (v) => (Number.isInteger(v) && (v as number) > 0 ? v : undefined),
  },
  flag: {
    expected: "a boolean, true or false",
    read: (v) => (typeof v === "boolean" ? v : undefined),
  },
  amount: {
    expected: "a number above 0",
    read: (v) =>
      typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined,
  },
  graph: { expected: "an object", read: readObject },
  object: { expected: "an object", read: readObject },
};

function readObject(v: unknown): unknown {
  const made = parsed(v);
  return isObject(made) ? made : undefined;
}

export const verbOf = (action: unknown): Verb | undefined =>
  VERBS.find((v) => v.name === action);

export function readWorkflowCall({
  action,
  ...args
}: Record<string, unknown>): { call: WorkflowCall } | { error: string } {
  const verb = verbOf(action);
  if (!verb) {
    const names = VERBS.map((v) => v.name).join(", ");
    return { error: `\`action\` must be one of: ${names}.` };
  }
  const read = readFields(verb.name, verb.fields, args, verb.problems);
  if ("error" in read) return read;
  return { call: { action: verb.name, ...read.values } };
}

/** The fields of one call of `name`, or every problem of them. */
export function readFields(
  name: string,
  fields: Verb["fields"],
  args: Record<string, unknown>,
  between?: Verb["problems"],
): { values: Values } | { error: string } {
  const takes = Object.keys(fields)
    .map((f) => `\`${f}\``)
    .join(", ");
  const problems: string[] = [];
  const values: Record<string, unknown> = {};
  // A `null` is how some models leave a field out.
  const given = Object.entries(args).filter(([, v]) => v !== null);
  for (const [key, value] of given) {
    const field = Object.hasOwn(fields, key) ? fields[key] : undefined;
    if (!field) {
      problems.push(`\`${key}\`: \`${name}\` does not take it.`);
      continue;
    }
    const { expected, read } = TYPES[field.type];
    const made = read(value);
    if (made === undefined) problems.push(`\`${key}\` must be ${expected}.`);
    else values[key] = made;
  }
  for (const [key, { required }] of Object.entries(fields)) {
    if (required && !given.some(([n]) => n === key)) {
      problems.push(`\`${name}\` needs \`${key}\`.`);
    }
  }
  if (problems.length === 0) {
    problems.push(...(between?.(values as Values) ?? []));
  }
  if (problems.length === 0) return { values: values as Values };
  return { error: `${problems.join("\n")}\n\`${name}\` takes: ${takes}.` };
}
