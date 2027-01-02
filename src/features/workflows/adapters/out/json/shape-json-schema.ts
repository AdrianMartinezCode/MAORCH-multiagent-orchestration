// The form of a graph and of a shape's content as JSON (docs/plan/workflow-graphs/
// w2-store.md, "One JSON format"). The order of the fields here is the order they
// are written in. Each object and union has its name as its zod message, which
// `shape-json-problems.ts` words a problem from.

import { z } from "zod";
import type { Effort } from "../../../../../core/agent/domain/model/agent-spec.ts";
import type {
  AgentNode,
  EndNode,
  ForEach,
  Graph,
  GraphDocument,
  GraphEdge,
  GraphInput,
  GraphLimits,
  GraphOutput,
  GraphParameter,
  GraphValue,
  HumanNode,
  ValueType,
  WorkflowNode,
} from "../../../domain/model/graph.ts";
import type { ShapeFields } from "../../../domain/model/shape.ts";

type Snake<S extends string> = S extends `${infer Head}${infer Tail}`
  ? `${Head extends Lowercase<Head> ? Head : `_${Lowercase<Head>}`}${Snake<Tail>}`
  : S;

/** A schema for each field of `T`, so a new field of the domain does not compile. */
type Fields<T> = Record<Snake<Extract<keyof T, string>>, z.ZodType>;

export type ShapeContent = Pick<
  ShapeFields,
  "name" | "title" | "description" | "whenToUse" | "notFor" | "graph"
>;

/** The known fields of each object, by its name. */
export const OBJECTS = new Map<string, readonly string[]>();

export type Union = {
  /** The allowed forms, in words. */
  readonly forms: string;
  /** The fields that its object forms have. */
  readonly keys: readonly string[];
  /** The form a value was meant to have, if that can be told. */
  readonly pick: (value: unknown) => number | undefined;
};

export const UNIONS = new Map<string, Union>();

function object<S extends z.ZodRawShape>(name: string, shape: S) {
  OBJECTS.set(name, Object.keys(shape));
  return z.strictObject(shape, { error: () => name });
}

function union<O extends readonly [z.ZodType, ...z.ZodType[]]>(
  name: string,
  options: O,
  form: Union,
) {
  UNIONS.set(name, form);
  return z.union(options, { error: () => name });
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Picks the form that is the first to have one of the fields of the value. */
const byKey =
  (...forms: readonly (readonly string[])[]) =>
  (value: unknown) => {
    if (!isObject(value)) return undefined;
    const found = forms.findIndex((keys) =>
      keys.some((key) => Object.hasOwn(value, key)),
    );
    return found < 0 ? undefined : found;
  };

function isJson(value: unknown): value is GraphValue {
  if (value === null || ["string", "boolean"].includes(typeof value))
    return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJson);
  return isObject(value) && Object.values(value).every(isJson);
}

const text = z.string();
const number = z.number();
const boolean = z.boolean();
const texts = z.array(text);
// Not `z.json()` or `z.record`: data must come through as it is, `__proto__` too.
const json = z.custom<GraphValue>(isJson);

const VALUE_TYPES = [
  "text",
  "number",
  "boolean",
  "list",
  "json",
] as const satisfies readonly ValueType[];

const EFFORTS = [
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const satisfies readonly Effort[];

export const parameterRef = object("a parameter reference", {
  parameter: text,
});

export const outputRef = object("an output reference", {
  node: text,
  output: text,
});

const REFERENCE_FORMS = '{"parameter": name} or {"node": id, "output": name}';

const reference = union("a reference", [parameterRef, outputRef], {
  forms: REFERENCE_FORMS,
  keys: ["parameter", "node", "output"],
  pick: byKey(["parameter"], ["node", "output"]),
});

const scalar = union("a scalar", [text, number, boolean], {
  forms: "a text, a number or true or false",
  keys: [],
  pick: () => undefined,
});

export const comparisons = {
  equal: object("an eq or ne comparison", {
    op: z.enum(["eq", "ne"]),
    ref: reference,
    value: scalar,
  }),
  ordered: object("a gt, gte, lt or lte comparison", {
    op: z.enum(["gt", "gte", "lt", "lte"]),
    ref: reference,
    value: number,
  }),
  among: object("an in comparison", {
    op: z.literal("in"),
    ref: reference,
    value: z.array(scalar),
  }),
  empty: object("an empty comparison", {
    op: z.literal("empty"),
    ref: reference,
  }),
};

export const OPS = ["eq", "ne", "gt", "gte", "lt", "lte", "in", "empty"];

const comparison = z.discriminatedUnion(
  "op",
  [
    comparisons.equal,
    comparisons.ordered,
    comparisons.among,
    comparisons.empty,
  ],
  { error: () => "a comparison" },
);

const condition: z.ZodType = z.lazy(() => conditionForms);

const conditionForms = union(
  "a condition",
  [
    object("an all condition", { all: z.array(condition) }),
    object("an any condition", { any: z.array(condition) }),
    object("a not condition", { not: condition }),
    comparison,
  ],
  {
    forms:
      '{"all": [conditions]}, {"any": [conditions]}, {"not": condition} or {"op", "ref", "value"}',
    keys: ["all", "any", "not", "op", "ref", "value"],
    pick: byKey(["all"], ["any"], ["not"], ["op", "ref", "value"]),
  },
);

export const parameter = object("a parameter", {
  name: text,
  type: z.enum(VALUE_TYPES),
  description: text,
  required: boolean,
  default: json.optional(),
  allowed: z.array(json).optional(),
  min_items: number.optional(),
} satisfies Fields<GraphParameter>);

export const output = object("an output", {
  name: text,
  type: z.enum(VALUE_TYPES),
} satisfies Fields<GraphOutput>);

const inputFields = {
  node: text,
  output: text,
  optional: boolean.optional(),
  rounds: z.enum(["last", "all"]).optional(),
} satisfies Fields<GraphInput>;

export const input = object("an input", inputFields);

export const endOutput = object("an output of an end", {
  name: text,
  ...inputFields,
});

export const forEach = object("a for_each", {
  over: reference,
  max: number.optional(),
  at_once: number.optional(),
  allow_failed_items: boolean.optional(),
} satisfies Fields<ForEach>);

export const sameAs = object("a context", { same_as: text });

const context = union("context", [z.literal("fresh"), sameAs], {
  forms: '"fresh" or {"same_as": node id}',
  keys: ["same_as"],
  pick: (value) => (isObject(value) ? 1 : undefined),
});

const agent = union("agent", [text, texts, parameterRef], {
  forms: 'a name, a list of names or {"parameter": name}',
  keys: ["parameter"],
  pick: (value) => {
    if (Array.isArray(value)) return 1;
    return isObject(value) ? 2 : undefined;
  },
});

const effort = union("effort", [z.enum(EFFORTS), parameterRef], {
  forms: `one of ${EFFORTS.join(", ")} or {"parameter": name}`,
  keys: ["parameter"],
  pick: (value) => (isObject(value) ? 1 : undefined),
});

const values = z
  .custom<Record<string, GraphValue>>((v) => isObject(v) && isJson(v))
  .meta({
    type: "object",
    description:
      'By parameter name: a JSON value, {"parameter": name}, {"node": id, "output": name}, or {"item": true or a field}.',
  });

const shared = {
  join: z.enum(["all", "some"]).optional(),
  max_runs: number.optional(),
  tags: z.array(z.enum(["writes", "checks"])).optional(),
};
const head = <K extends string>(kind: K) => ({
  id: text,
  kind: z.literal(kind),
});

export const nodes = {
  agent: object("an agent node", {
    ...head("agent"),
    ...shared,
    agent,
    instructions: text,
    inputs: z.array(input).optional(),
    outcomes: texts,
    outputs: z.array(output).optional(),
    acceptance: text.optional(),
    context: context.optional(),
    for_each: forEach.optional(),
    retry: number.optional(),
    budget_usd: number.optional(),
    timeout: number.optional(),
    effort: effort.optional(),
    documents: texts.optional(),
  } satisfies Fields<AgentNode>),
  human: object("a human node", {
    ...head("human"),
    ...shared,
    instructions: text,
    inputs: z.array(input).optional(),
    outcomes: texts,
    multiple: boolean.optional(),
    asks: z.enum(["caller", "human"]).optional(),
    documents: texts.optional(),
  } satisfies Fields<HumanNode>),
  workflow: object("a workflow node", {
    ...head("workflow"),
    ...shared,
    shape: text,
    with: values.optional(),
    inputs: z.array(input).optional(),
    outcomes: texts,
    outputs: z.array(output).optional(),
    for_each: forEach.optional(),
    retry: number.optional(),
    budget_usd: number.optional(),
    timeout: number.optional(),
  } satisfies Fields<WorkflowNode>),
  end: object("an end node", {
    ...head("end"),
    name: text,
    result: z.enum(["success", "failed", "stopped"]),
    outputs: z.array(endOutput).optional(),
  } satisfies Fields<EndNode>),
};

const node = z.discriminatedUnion(
  "kind",
  [nodes.agent, nodes.human, nodes.workflow, nodes.end],
  { error: () => "a node" },
);

export const edge = object("an edge", {
  from: text,
  to: text,
  on: text,
  when: condition.optional(),
  else: boolean.optional(),
  max_times: number.optional(),
  output: text.optional(),
} satisfies Fields<GraphEdge>);

export const limits = object("the limits", {
  max_executions: number.optional(),
  budget_usd: number.optional(),
  hours: number.optional(),
} satisfies Fields<GraphLimits>);

export const document = object("a document", {
  name: text,
  text,
} satisfies Fields<GraphDocument>);

const graphFields = {
  start: text,
  parameters: z.array(parameter).optional(),
  limits: limits.optional(),
  policies: z.array(z.literal("check_writes")).optional(),
  nodes: z.array(node),
  edges: z.array(edge),
  documents: z.array(document).optional(),
} satisfies Fields<Graph>;

export const graph = object("a graph", graphFields);

const shapeTexts = {
  name: text,
  title: text,
  description: text,
  when_to_use: text,
  not_for: text,
} satisfies Omit<Fields<ShapeContent>, "graph">;

export const shape = object("a shape", { ...shapeTexts, ...graphFields });
