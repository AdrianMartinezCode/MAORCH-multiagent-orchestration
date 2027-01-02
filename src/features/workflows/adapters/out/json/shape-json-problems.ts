// What zod says of a graph's JSON, as the problems `checkGraph` gives: short, at
// a node or an edge, and what to do. An error inside a union is told for the one
// form the value was meant to have.

import type { z } from "zod";
import {
  atEdge,
  atNode,
  atParameter,
  type GraphProblem,
} from "../../../domain/model/graph-check-problem.ts";
import { nodes, OBJECTS, OPS, UNIONS } from "./shape-json-schema.ts";

type Issue = z.core.$ZodIssue;
type Path = readonly PropertyKey[];

/** Fields of a stored shape that a file or a call does not give. */
const STORED = [
  "id",
  "scope",
  "origin",
  "lifetime",
  "status",
  "version",
  "maker",
  "made_by",
  "tainted",
  "top_task",
];

const TYPES: Record<string, string> = {
  string: "a text",
  number: "a number",
  boolean: "true or false",
  array: "a list",
  object: "an object",
};

function at(json: unknown, path: Path): unknown {
  let value = json;
  for (const key of path) {
    if (typeof value !== "object" || value === null) return undefined;
    if (!Object.hasOwn(value, key)) return undefined;
    value = (value as Record<PropertyKey, unknown>)[key];
  }
  return value;
}

function kindOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return TYPES.array as string;
  if (typeof value === "number" && !Number.isFinite(value)) return `${value}`;
  return TYPES[typeof value] ?? `a ${typeof value}`;
}

/** The node, edge or entry a path is in, and the rest of the path. */
export function place(json: unknown, path: Path): { at: string; rest: Path } {
  const [list, index] = path;
  if (typeof index !== "number") return { at: "graph", rest: path };
  const field = (name: string) => {
    const value = at(json, [list as string, index, name]);
    return typeof value === "string" ? value : undefined;
  };
  const rest = path.slice(2);
  const entry = `${String(list)}[${index}]`;
  if (list === "nodes") {
    const id = field("id");
    return { at: id === undefined ? entry : atNode(id), rest };
  }
  if (list === "edges") {
    const [from, to, on] = [field("from"), field("to"), field("on")];
    const told = from !== undefined && to !== undefined && on !== undefined;
    return { at: told ? atEdge({ from, to, on }) : entry, rest };
  }
  if (list === "parameters") {
    const name = field("name");
    return { at: name === undefined ? entry : atParameter(name), rest };
  }
  if (list === "documents") return { at: entry, rest };
  return { at: "graph", rest: path };
}

export const named = (path: Path): string =>
  path.reduce<string>((name, key) => {
    if (typeof key === "number") return `${name}[${key}]`;
    return name === "" ? String(key) : `${name}.${String(key)}`;
  }, "");

const quoted = (values: readonly unknown[]) =>
  values.map((v) => JSON.stringify(v)).join(", ");

/** The fewest single-letter changes from `a` to `b`. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      next.push(
        Math.min(
          (row[j - 1] as number) + same,
          (row[j] as number) + 1,
          (next[j - 1] as number) + 1,
        ),
      );
    }
    row = next;
  }
  return row[b.length] as number;
}

/** The known field that `key` was most likely meant to be, if one is close. */
function nearest(key: string, known: readonly string[]): string | undefined {
  const plain = (name: string) => name.toLowerCase().replaceAll(/[_-]/g, "");
  const ranked = known
    .map((name) => ({ name, far: distance(plain(key), plain(name)) }))
    .sort((a, b) => a.far - b.far);
  const most = Math.min(2, Math.floor(plain(key).length / 2));
  const best = ranked[0];
  return best && best.far <= most ? best.name : undefined;
}

/** Why `key` is no field of `object`, and what to write instead. */
function unknownField(object: string, key: string, name: string): string {
  if (object === "a shape" && STORED.includes(key)) {
    return `\`${name}\` is not read from a shape, since the store sets it; remove it.`;
  }
  const no = `\`${name}\` is not a field of ${object}`;
  const others = Object.entries(nodes).filter(([, schema]) =>
    Object.hasOwn(schema.shape, key),
  );
  if (object.endsWith(" node") && others.length > 0) {
    const kinds = others.map(([kind]) => `\`${kind}\``).join(" or ");
    return `${no}; only a node of kind ${kinds} has it. Remove it.`;
  }
  const near = nearest(key, OBJECTS.get(object) ?? []);
  return near ? `${no}; use \`${near}\`.` : `${no}; remove it.`;
}

/** What a field that is not there takes. */
function wanted(issue: Issue): string {
  if (issue.code === "invalid_type") return TYPES[issue.expected] ?? "a value";
  if (issue.code === "invalid_value") return `one of ${quoted(issue.values)}`;
  if (issue.code !== "invalid_union") return "a JSON value";
  const union = UNIONS.get(issue.message);
  if (union) return union.forms;
  return `one of ${quoted(issue.message === "a node" ? Object.keys(nodes) : OPS)}`;
}

function sentence(issue: Issue, value: unknown, name: string): string {
  const subject = name === "" ? "This" : `\`${name}\``;
  if (value === undefined && name !== "") {
    return `${subject} is missing; add it (${wanted(issue)}).`;
  }
  if (issue.code === "invalid_type") {
    const type = wanted(issue);
    return `${subject} must be ${type}, not ${kindOf(value)}; write ${type}.`;
  }
  if (issue.code === "invalid_value") {
    return `${subject} must be ${wanted(issue)}; use one of them.`;
  }
  if (issue.code === "invalid_union") {
    const union = UNIONS.get(issue.message);
    // A value of no form may still have a field that is nearly right.
    const hints =
      union && typeof value === "object" && value !== null
        ? Object.keys(value).flatMap((key) => {
            const near = nearest(key, union.keys);
            return near && near !== key
              ? [` For \`${key}\`, use \`${near}\`.`]
              : [];
          })
        : [];
    return `${subject} must be ${wanted(issue)}; rewrite it.${hints.join("")}`;
  }
  return `${subject} must hold only JSON values (text, finite numbers, true, false, null, lists and objects); replace the others.`;
}

/** Every problem of `issues`, found in `json`. */
export function shapeProblems(
  issues: readonly Issue[],
  json: unknown,
): GraphProblem[] {
  const found: GraphProblem[] = [];
  const add = (path: Path, problem: (name: string) => string) => {
    const where = place(json, path);
    found.push({ at: where.at, problem: problem(named(where.rest)) });
  };
  const walk = (list: readonly Issue[], base: Path) => {
    for (const issue of list) {
      const path = [...base, ...issue.path];
      const value = at(json, path);
      if (issue.code === "unrecognized_keys") {
        for (const key of issue.keys) {
          add([...path, key], (name) => unknownField(issue.message, key, name));
        }
        continue;
      }
      if (issue.code === "invalid_union" && value !== undefined) {
        const form = UNIONS.get(issue.message)?.pick(value);
        const inner = form === undefined ? undefined : issue.errors[form];
        if (inner) {
          walk(inner, path);
          continue;
        }
      }
      add(path, (name) => sentence(issue, value, name));
    }
  };
  walk(issues, []);
  return found;
}
