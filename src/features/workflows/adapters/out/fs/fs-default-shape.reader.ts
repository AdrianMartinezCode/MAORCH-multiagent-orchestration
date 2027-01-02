// The default files, one JSON file per shape:
// `{ "system": true, "shape": { name, title, …, the graph } }`, `system` only for
// those the server itself starts.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { DefaultShapeFile } from "../../../domain/model/default-shape.ts";
import type { GraphProblem } from "../../../domain/model/graph-check-problem.ts";
import { textProblems } from "../../../domain/model/shape-name.ts";
import type { DefaultShapeReader } from "../../../ports/out/default-shape.reader.ts";
import { readShapeContent } from "../json/shape-json.mapper.ts";

/** Found from this file, so the working directory does not matter. */
export const DEFAULTS_FOLDER = join(import.meta.dirname, "../../../defaults");

const SUFFIX = ".json";

type Read = {
  readonly file: DefaultShapeFile;
  /** The shape name in the file, when it has one. */
  readonly claims?: string;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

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

function parse(name: string, json: unknown): Read {
  if (!isObject(json)) {
    const problem = 'A default file is an object: `{ "shape": { … } }`.';
    return { file: { name, problems: [{ at: "file", problem }] } };
  }
  const problems = wrapperProblems(json);
  const { shape } = json;
  const claims =
    isObject(shape) && typeof shape.name === "string" ? shape.name : undefined;
  const read = shape === undefined ? undefined : readShapeContent(shape);
  if (read && "problems" in read) problems.push(...read.problems);
  if (read && "value" in read) problems.push(...textProblems(read.value));
  if (claims !== undefined && claims !== name) {
    problems.push({
      at: "name",
      problem: `The shape is named \`${claims}\` and the file \`${name}${SUFFIX}\`; make them agree.`,
    });
  }
  const named = claims === undefined ? {} : { claims };
  if (problems.length === 0 && read && "value" in read) {
    const { graph, ...texts } = read.value;
    const draft = { ...texts, graph };
    return { file: { name, system: json.system === true, draft }, ...named };
  }
  const declared = claims === name ? undefined : claims;
  return {
    file: { name, problems, ...(declared === undefined ? {} : { declared }) },
    ...named,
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
    return parse(name, json);
  }
}
