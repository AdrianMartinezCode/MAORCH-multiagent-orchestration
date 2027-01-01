// A graph, or a shape's content, from JSON and back: the one format of agents,
// default files, routes, the CLI and the database. It checks the form only;
// `checkGraph` checks the rest.

import { z } from "zod";
import type { Condition } from "../../../domain/model/condition.ts";
import type { Graph } from "../../../domain/model/graph.ts";
import type { GraphProblem } from "../../../domain/model/graph-check-problem.ts";
import { shapeProblems } from "./shape-json-problems.ts";
import * as schema from "./shape-json-schema.ts";

export type ShapeContent = schema.ShapeContent;

export type JsonRead<T> =
  | { readonly value: T }
  | { readonly problems: readonly GraphProblem[] };

type Json = Record<string, unknown>;
type Way = "read" | "write";
// biome-ignore lint/suspicious/noExplicitAny: each converter knows its own value
type Convert = Readonly<Record<string, (value: any) => unknown>>;

const camel = (name: string) =>
  name.replaceAll(/_(\w)/g, (_, letter: string) => letter.toUpperCase());

/** As the domain tells it: an object of exactly these two texts. */
const isOutputRef = (value: unknown): value is object =>
  typeof value === "object" &&
  value !== null &&
  Object.keys(value).sort().join() === "node,output" &&
  Object.values(value).every((v) => typeof v === "string");

/** Translates the objects of a graph one way: JSON names or the domain's. */
function translator(way: Way) {
  /** The fields that `source` has, in the schema's order. */
  const object =
    (of: { shape: object }, convert: Convert = {}) =>
    (source: object): Json =>
      Object.fromEntries(
        Object.keys(of.shape).flatMap((written) => {
          const domain = camel(written);
          const [from, to] =
            way === "read" ? [written, domain] : [domain, written];
          const value = (source as Json)[from];
          if (value === undefined) return [];
          const converted = convert[written];
          return [[to, converted ? converted(value) : value]];
        }),
      );
  const each =
    <T>(convert: (entry: T) => unknown) =>
    (list: readonly T[]) =>
      list.map(convert);

  const reference = (ref: object) =>
    object("parameter" in ref ? schema.parameterRef : schema.outputRef)(ref);
  const condition = (when: Condition): unknown => {
    if ("all" in when) return { all: when.all.map(condition) };
    if ("any" in when) return { any: when.any.map(condition) };
    if ("not" in when) return { not: condition(when.not) };
    const of = {
      eq: schema.comparisons.equal,
      ne: schema.comparisons.equal,
      gt: schema.comparisons.ordered,
      gte: schema.comparisons.ordered,
      lt: schema.comparisons.ordered,
      lte: schema.comparisons.ordered,
      in: schema.comparisons.among,
      empty: schema.comparisons.empty,
    }[when.op];
    return object(of, { ref: reference })(when);
  };

  // A value of `with` is data, except an output reference, which has an order.
  const filled = (value: unknown) =>
    isOutputRef(value) ? object(schema.outputRef)(value) : value;

  const inNode: Convert = {
    with: (values: object) =>
      Object.fromEntries(
        Object.entries(values).map(([name, value]) => [name, filled(value)]),
      ),
    inputs: each(object(schema.input)),
    outputs: each(object(schema.output)),
    for_each: object(schema.forEach, { over: reference }),
    context: (value) =>
      typeof value === "string" ? value : object(schema.sameAs)(value),
  };
  const node = (source: { kind: keyof typeof schema.nodes }) =>
    object(schema.nodes[source.kind], {
      ...inNode,
      // The outputs of an end also say where each comes from.
      ...(source.kind === "end"
        ? { outputs: each(object(schema.endOutput)) }
        : {}),
    })(source);

  const inGraph: Convert = {
    parameters: each(object(schema.parameter)),
    limits: object(schema.limits),
    nodes: each(node),
    edges: each(object(schema.edge, { when: condition })),
    documents: each(object(schema.document)),
  };
  return {
    graph: object(schema.graph, inGraph),
    shape: object(schema.shape, inGraph),
  };
}

const read = translator("read");
const write = translator("write");

const TEXTS = ["name", "title", "description", "whenToUse", "notFor"];

function parsed<T>(
  of: z.ZodType,
  json: unknown,
  toDomain: (data: Json) => T,
): JsonRead<T> {
  const result = of.safeParse(json);
  return result.success
    ? { value: toDomain(result.data as Json) }
    : { problems: shapeProblems(result.error.issues, json) };
}

export function readGraph(json: unknown): JsonRead<Graph> {
  return parsed(schema.graph, json, (data) => read.graph(data) as Graph);
}

export function readShapeContent(json: unknown): JsonRead<ShapeContent> {
  return parsed(schema.shape, json, (data) => {
    const fields = Object.entries(read.shape(data));
    const own = (text: boolean) =>
      Object.fromEntries(
        fields.filter(([key]) => TEXTS.includes(key) === text),
      );
    return { ...own(true), graph: own(false) } as ShapeContent;
  });
}

export function writeGraph(graph: Graph): Json {
  return write.graph(graph);
}

export function writeShapeContent({ graph, ...texts }: ShapeContent): Json {
  return write.shape({ ...texts, ...graph });
}

/** The JSON Schema of a shape's content, for a tool and the guide. */
export function shapeJsonSchema(): Json {
  return z.toJSONSchema(schema.shape, { unrepresentable: "any" });
}
