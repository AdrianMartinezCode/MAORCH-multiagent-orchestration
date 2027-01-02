// A plugin's markdown workflow folder, checked and read as its steps: the
// frontmatter of `WORKFLOW.md` and of the `.md` files below it (ADR 0108). Every
// problem is an AgentConfigError that names file and field.

import { AGENT_ID } from "../../../../core/agent/domain/model/agent-id.ts";
import type { AgentNames } from "../../../../core/plugin/domain/model/plugin-id.ts";
import { AgentConfigError } from "../../../../core/shared/agent-config.error.ts";
import type { FolderWorkflow } from "./plugin-folder.ts";
import { checkLoopFiles, LOOP_KEYS, loopOf } from "./plugin-folder-loop.ts";

/** A markdown file as it is on disk. */
export type FolderFileText = {
  /** Where it is, for the errors. */
  readonly file: string;
  /** Relative to the workflow folder, with `/`: `spec.md`, `protocols/retry.md`. */
  readonly path: string;
  /** Its frontmatter, not checked. */
  readonly data: unknown;
  readonly body: string;
};

export type FolderFile = {
  readonly name: string;
  readonly file: string;
  readonly path: string;
  readonly description: string;
  readonly text: string;
  readonly agent?: string;
  readonly gate?: boolean;
  readonly next?: readonly string[];
  readonly order?: number;
  /** What only a loop's files carry: `role`, `check` and `criteria`, as written. */
  readonly loop: Readonly<Record<string, unknown>>;
};

const NAME = /^[a-z0-9-]+$/;
const DESCRIPTION_MAX = 300;
const KINDS = ["sequence", "verification-loop"];
const ROOT_KEYS = ["name", "description", "kind"];
const FILE_KEYS = ["name", "description", "agent", "gate", "next", "order"];

const baseOf = (path: string) =>
  path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, "");

const failer =
  (file: string) =>
  (field: string | null, problem: string): never => {
    throw new AgentConfigError(file, field, problem);
  };

/** The frontmatter as a mapping with known keys, named `name`. */
function head(
  { file, data }: Pick<FolderFileText, "file" | "data">,
  name: string,
  keys: readonly string[],
) {
  const fail = failer(file);
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return fail(null, "frontmatter must be a YAML mapping");
  }
  const raw = data as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    if (!keys.includes(key)) {
      fail(key, `unknown key (expected ${keys.join(", ")})`);
    }
  }
  if (raw.name !== name) {
    fail("name", `must be "${name}" (the file or folder name)`);
  }
  const { description } = raw;
  if (typeof description !== "string" || description.trim() === "") {
    return fail("description", "must be a non-empty string");
  }
  const line = description.trim();
  if (line.includes("\n")) fail("description", "must be one line");
  if (line.length > DESCRIPTION_MAX) {
    fail("description", `must be at most ${DESCRIPTION_MAX} characters`);
  }
  return { raw, description: line };
}

function readFile(
  text: FolderFileText,
  loop: boolean,
  agents: AgentNames,
): FolderFile {
  const { file, path, body } = text;
  const fail = failer(file);
  const name = baseOf(path);
  const own = loop ? LOOP_KEYS.file : [];
  const { raw, description } = head(text, name, [...FILE_KEYS, ...own]);
  const { agent, gate, next, order } = raw;
  let id: string | undefined;
  if (agent !== undefined) {
    if (typeof agent !== "string" || !AGENT_ID.test(agent)) {
      return fail("agent", "must be an agent id");
    }
    // A short name means the plugin's agent first, then core's (ADR 0154).
    id = agents.resolve(agent);
    if (!agents.has(id)) {
      fail("agent", `"${agent}" is not an agent in agents/`);
    }
  }
  if (gate !== undefined && gate !== "human") fail("gate", "must be human");
  if (
    next !== undefined &&
    (!Array.isArray(next) || next.some((n) => typeof n !== "string"))
  ) {
    fail("next", "must be a list of file names");
  }
  if (order !== undefined && !Number.isInteger(order)) {
    fail("order", "must be an integer");
  }
  return {
    name,
    file,
    path,
    description,
    text: body.trim(),
    ...(id !== undefined && { agent: id }),
    ...(gate !== undefined && { gate: true }),
    ...(next !== undefined && {
      next: (next as string[]).map((n) => n.trim()),
    }),
    ...(order !== undefined && { order: order as number }),
    loop: Object.fromEntries(
      own.flatMap((key) => (raw[key] === undefined ? [] : [[key, raw[key]]])),
    ),
  };
}

function checkNames(files: readonly FolderFile[], folder: string) {
  const names = new Set<string>();
  for (const { name, file } of files) {
    if (names.has(name)) {
      failer(file)("name", `"${name}" is used twice in ${folder}`);
    }
    names.add(name);
  }
  for (const { next, file } of files) {
    const missing = next?.find((n) => !names.has(n));
    if (missing !== undefined) {
      failer(file)("next", `"${missing}" is not a file of ${folder}`);
    }
  }
}

/** Missing `order` last, then by file name. */
const byOrder = (a: FolderFile, b: FolderFile) =>
  (a.order ?? Number.POSITIVE_INFINITY) -
    (b.order ?? Number.POSITIVE_INFINITY) ||
  (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/** The folder `name` from its `WORKFLOW.md` and its other files. */
export function readFolder(
  name: string,
  root: FolderFileText,
  texts: readonly FolderFileText[],
  agents: AgentNames,
): { description: string; folder: FolderWorkflow } {
  const fail = failer(root.file);
  const kind = (root.data as { kind?: unknown } | null)?.kind ?? "sequence";
  if (typeof kind !== "string" || !KINDS.includes(kind)) {
    fail("kind", `must be one of ${KINDS.join(", ")}`);
  }
  const loop = kind === "verification-loop";
  const keys = [...ROOT_KEYS, ...(loop ? LOOP_KEYS.root : [])];
  const { raw, description } = head(root, name, keys);
  if (!NAME.test(name)) {
    fail(null, "folder name must be lowercase letters, digits or -");
  }
  const files = texts.map((text) => readFile(text, loop, agents));
  checkNames(files, name);
  if (loop) checkLoopFiles(files, root.file);

  const steps = files
    .filter((f) => !f.path.includes("/"))
    .filter((f) => !loop || f.loop.role !== undefined)
    .sort(byOrder);
  return {
    description,
    folder: {
      howTo: root.body,
      steps: steps.map(({ loop: { role }, ...step }) => ({
        name: step.name,
        description: step.description,
        text: step.text,
        ...(step.agent !== undefined && { agent: step.agent }),
        ...(step.gate && { gate: true }),
        ...(step.next && { next: step.next }),
        ...(loop && { role: role as "maker" | "verifier" }),
      })),
      others: files
        .filter((f) => !steps.includes(f))
        .map((f) => ({
          name: f.path.replace(/\.md$/, "").replaceAll("/", "-"),
          text: f.text,
        })),
      ...(loop && { loop: loopOf(raw, root.file) }),
    },
  };
}
