// The default files, one JSON file per shape:
// `{ "system": true, "shape": { name, title, …, the graph } }`, `system` only for
// those the server itself starts. In `shape`, `{ "$file": "<path>" }` stands
// for the text of that markdown file of the folder. Only default files may.
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { DefaultShapeFile } from "../../../domain/model/default-shape.ts";
import type { GraphProblem } from "../../../domain/model/graph-check-problem.ts";
import { textProblems } from "../../../domain/model/shape-name.ts";
import type { DefaultShapeReader } from "../../../ports/out/default-shape.reader.ts";
import { readShapeContent } from "../json/shape-json.mapper.ts";
import { named, place } from "../json/shape-json-problems.ts";

/** Found from this file, so the working directory does not matter. */
export const DEFAULTS_FOLDER = join(import.meta.dirname, "../../../defaults");

const SUFFIX = ".json";
const TEXT_FILE = "$file";

type Read = {
  readonly file: DefaultShapeFile;
  /** The shape name in the file, when it has one. */
  readonly claims?: string;
};

type Path = (string | number)[];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The text of the markdown file at `path` in `folder`, or why there is none. */
function textOf(
  folder: string,
  path: string,
): { readonly text: string } | { readonly why: string } {
  if (isAbsolute(path) || path.split("/").includes("..")) {
    return { why: `\`${path}\` leaves the folder of the default files.` };
  }
  if (!path.endsWith(".md")) {
    return { why: `\`${path}\` is no markdown file (\`.md\`).` };
  }
  try {
    const full = join(folder, path);
    // A link anywhere on the way makes the real path another one.
    if (realpathSync(full) !== join(realpathSync(folder), path)) {
      return { why: `\`${path}\` goes through a link.` };
    }
    return { text: readFileSync(full, "utf8").trimEnd() };
  } catch (e) {
    return { why: `\`${path}\` cannot be read: ${(e as Error).message}` };
  }
}

/** `value` with each `$file` object replaced by its text. */
function withTexts(
  folder: string,
  json: unknown,
  value: unknown,
  path: Path,
  problems: GraphProblem[],
): unknown {
  const inner = (v: unknown, key: string | number) =>
    withTexts(folder, json, v, [...path, key], problems);
  if (Array.isArray(value)) return value.map(inner);
  if (!isObject(value)) return value;
  if (!Object.hasOwn(value, TEXT_FILE)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [key, inner(v, key)]),
    );
  }
  const file = value[TEXT_FILE];
  const read =
    Object.keys(value).length > 1 || typeof file !== "string"
      ? {
          why: `write \`{ "${TEXT_FILE}": "<path>" }\` with nothing else, not ${JSON.stringify(value)}.`,
        }
      : textOf(folder, file);
  if ("text" in read) return read.text;
  const { at, rest } = place(json, path);
  problems.push({ at, problem: `\`${named(rest)}\`: ${read.why}` });
  return value;
}

function wrapperProblems(json: Record<string, unknown>): GraphProblem[] {
  const problems: GraphProblem[] = Object.keys(json)
    .filter((key) => key !== "system" && key !== "shape")
    .map((key) => ({
      at: key,
      problem: `\`${key}\` is no field of a default file; remove it.`,
    }));
  if (json.system !== undefined && typeof json.system !== "boolean") {
    problems.push({ at: "system", problem: "`system` is `true` or `false`." });
  }
  if (json.shape === undefined) {
    problems.push({ at: "shape", problem: "`shape` is missing." });
  }
  return problems;
}

function parse(folder: string, name: string, json: unknown): Read {
  if (!isObject(json)) {
    const problem = 'A default file is an object: `{ "shape": { … } }`.';
    return { file: { name, problems: [{ at: "file", problem }] } };
  }
  const problems = wrapperProblems(json);
  const missing: GraphProblem[] = [];
  const shape = withTexts(folder, json.shape, json.shape, [], missing);
  problems.push(...missing);
  const claims =
    isObject(shape) && typeof shape.name === "string" ? shape.name : undefined;
  // A shape with a text that is missing would only add problems that follow.
  const read =
    shape === undefined || missing.length > 0
      ? undefined
      : readShapeContent(shape);
  if (read && "problems" in read) problems.push(...read.problems);
  if (read && "value" in read) problems.push(...textProblems(read.value));
  if (claims !== undefined && claims !== name) {
    problems.push({
      at: "name",
      problem: `The shape is named \`${claims}\` and the file \`${name}${SUFFIX}\`; make them agree.`,
    });
  }
  const told = claims === undefined ? {} : { claims };
  if (problems.length === 0 && read && "value" in read) {
    const { graph, ...texts } = read.value;
    const draft = { ...texts, graph };
    return { file: { name, system: json.system === true, draft }, ...told };
  }
  const declared = claims === name ? undefined : claims;
  return {
    file: { name, problems, ...(declared === undefined ? {} : { declared }) },
    ...told,
  };
}

export class FsDefaultShapeReader implements DefaultShapeReader {
  constructor(private readonly folder: string = DEFAULTS_FOLDER) {}

  all(): readonly DefaultShapeFile[] {
    const read = readdirSync(this.folder)
      .filter((file) => file.endsWith(SUFFIX))
      .map((file) => file.slice(0, -SUFFIX.length))
      .sort()
      .map((name) => this.read(name));
    return read.map(({ file, claims }) => {
      const same = read.filter((r) => claims && r.claims === claims);
      if (same.length < 2) return file;
      const files = same.map((r) => `\`${r.file.name}${SUFFIX}\``);
      const problem = {
        at: "name",
        problem: `${files.join(" and ")} both name \`${claims}\`; keep one.`,
      };
      return {
        name: file.name,
        ...(claims === file.name ? {} : { declared: claims as string }),
        problems: ["problems" in file ? file.problems : [], problem].flat(),
      };
    });
  }

  private read(name: string): Read {
    let json: unknown;
    try {
      json = JSON.parse(
        readFileSync(join(this.folder, `${name}${SUFFIX}`), "utf8"),
      );
    } catch (e) {
      const problem = `It does not read as JSON: ${(e as Error).message}`;
      return { file: { name, problems: [{ at: "file", problem }] } };
    }
    return parse(this.folder, name, json);
  }
}
