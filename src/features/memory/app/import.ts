// `pnpm cli memory import`: moves the old MEMORY.md into scoped topics (ADR 0125).
import { join, resolve } from "node:path";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { Repositories } from "../../../ports/store/store.ts";
import {
  legacyLines,
  memoryFiles,
  readLegacy,
  readTopic,
  type Topic,
  writeTopic,
} from "./files.ts";
import { projectKey, sanitizeKey } from "./names.ts";

export const IMPORTED_TOPIC = "imported";
export const IMPORTED_DESCRIPTION =
  "Notes moved from the old MEMORY.md; sort them into topics.";

export type ImportPlan = {
  /** The legacy MEMORY.md. */
  file: string;
  role: string[];
  projects: { key: string; path: string; notes: string[] }[];
};

const MANY_TASKS = 1_000_000;

/** Every task workspace and agent workspace, as absolute paths. */
export function knownRepos(
  store: Pick<Repositories, "tasks">,
  specs: AgentSpec[],
): string[] {
  const paths = new Set<string>();
  for (const t of store.tasks.list({ limit: MANY_TASKS })) {
    if (t.workspace) paths.add(resolve(t.workspace));
  }
  for (const s of specs) if (s.workspace) paths.add(resolve(s.workspace));
  return [...paths];
}

/**
 * Key → repo path for every task workspace and agent workspace. A key that
 * stands for two paths is left out, so its notes stay in role memory.
 */
export function knownKeys(
  store: Pick<Repositories, "tasks">,
  specs: AgentSpec[],
): Map<string, string> {
  const byKey = new Map<string, Set<string>>();
  for (const p of knownRepos(store, specs)) {
    const key = sanitizeKey(p);
    byKey.set(key, (byKey.get(key) ?? new Set()).add(p));
  }
  const keys = new Map<string, string>();
  for (const [key, set] of byKey) {
    if (set.size === 1) keys.set(key, [...set][0] as string);
  }
  return keys;
}

const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Which legacy lines go to which scope; null when there is no legacy file. */
export function planImport(
  agentDir: string,
  keys: Map<string, string>,
): ImportPlan | null {
  const legacy = readLegacy(agentDir);
  if (!legacy) return null;
  const matchers = [...keys].map(([key, path]) => ({
    key,
    path,
    re: new RegExp(`^(?:${literal(key)}:|in ${literal(key)}[,:])\\s*`, "i"),
  }));
  const plan: ImportPlan = {
    file: join(agentDir, "memory", "MEMORY.md"),
    role: [],
    projects: [],
  };
  for (const note of legacy.notes) {
    const hit = matchers.find((m) => m.re.test(note));
    if (!hit) {
      plan.role.push(note);
      continue;
    }
    let project = plan.projects.find((p) => p.key === hit.key);
    if (!project) {
      project = { key: hit.key, path: hit.path, notes: [] };
      plan.projects.push(project);
    }
    // A bare `my-app:` heading has nothing after the name: it moves as it is.
    project.notes.push(note.replace(hit.re, "") || note);
  }
  return plan;
}

/**
 * Appends notes (tags and duplicates kept, no limits) to the `imported` topic
 * in `dir`; returns how many of them the file now holds. `undo` collects what
 * puts the topic back.
 */
function addImported(
  dir: string,
  notes: string[],
  undo: (() => void)[],
): number {
  if (notes.length === 0) return 0;
  const topic: Topic = readTopic(dir, IMPORTED_TOPIC) ?? {
    name: IMPORTED_TOPIC,
    description: IMPORTED_DESCRIPTION,
    always: false,
    modified: null,
    notes: [],
  };
  const before = [...topic.notes];
  undo.push(() => writeTopic(dir, { ...topic, notes: before }));
  topic.notes.push(...notes);
  writeTopic(dir, topic);
  return (readTopic(dir, IMPORTED_TOPIC)?.notes.length ?? 0) - before.length;
}

/**
 * Writes the plan's topics, then deletes the legacy file and its empty
 * folder; throws and keeps the file when fewer lines were written than read.
 * A failed import puts the topics back, so a retry duplicates nothing.
 */
export function applyImport(agentMemDir: string, plan: ImportPlan): void {
  const undo: (() => void)[] = [];
  try {
    let written = addImported(join(agentMemDir, "role"), plan.role, undo);
    for (const p of plan.projects) {
      const key = projectKey(agentMemDir, p.path, { create: true });
      const dir = join(agentMemDir, "projects", key);
      written += addImported(dir, p.notes, undo);
    }
    const text = memoryFiles().readLegacyText(plan.file);
    const read = text === null ? 0 : legacyLines(text).length;
    if (written < read) {
      throw new Error(
        `kept ${plan.file}: wrote ${written} of its ${read} lines; nothing deleted`,
      );
    }
    memoryFiles().removeLegacy(plan.file);
  } catch (e) {
    for (const restore of undo) restore();
    throw e;
  }
}
