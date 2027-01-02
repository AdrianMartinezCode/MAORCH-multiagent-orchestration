// What moving the old MEMORY.md into scoped topics does (ADR 0125): the repos a
// line may name, where each line goes, and whether any was lost.
import { resolve } from "node:path";
import type { AgentListing } from "../../../../core/agent/domain/model/agent-listing.ts";
import { keepsNoProject, legacyLines, type Topic } from "./topic.ts";
import { sanitizeKey } from "./topic-name.ts";

export const IMPORTED_TOPIC = "imported";
export const IMPORTED_DESCRIPTION =
  "Notes moved from the old MEMORY.md; sort them into topics.";

export type ImportPlan = {
  /** The legacy MEMORY.md. */
  file: string;
  role: string[];
  projects: { key: string; path: string; notes: string[] }[];
};

/** The named workspaces as absolute paths, each once. */
export function repoPaths(workspaces: (string | null | undefined)[]): string[] {
  const paths = new Set<string>();
  for (const w of workspaces) if (w) paths.add(resolve(w));
  return [...paths];
}

/**
 * Every task workspace and agent workspace, without those that keep no project
 * memory. A plugin agent's workspace names no repo here.
 */
export const knownRepos = (
  tasks: readonly { workspace?: string | null | undefined }[],
  agents: readonly AgentListing[],
): string[] =>
  repoPaths([
    ...tasks.map((t) => t.workspace),
    ...agents.flatMap((a) =>
      a.pluginId === undefined && a.spec ? [a.spec.workspace] : [],
    ),
  ]).filter((path) => !keepsNoProject(path));

/**
 * Key → repo path. A key that stands for two paths is left out, so its notes
 * stay in role memory.
 */
export function repoKeys(paths: string[]): Map<string, string> {
  const byKey = new Map<string, Set<string>>();
  for (const p of paths) {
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

/** Which legacy lines of `file` go to which scope. */
export function planImport(
  file: string,
  notes: readonly string[],
  keys: Map<string, string>,
): ImportPlan {
  const matchers = [...keys].map(([key, path]) => ({
    key,
    path,
    re: new RegExp(`^(?:${literal(key)}:|in ${literal(key)}[,:])\\s*`, "i"),
  }));
  const plan: ImportPlan = { file, role: [], projects: [] };
  for (const note of notes) {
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
 * The `imported` topic with the notes appended: tags and duplicates kept, no
 * limits.
 */
export function withImported(existing: Topic | null, notes: string[]): Topic {
  const topic = existing ?? {
    name: IMPORTED_TOPIC,
    description: IMPORTED_DESCRIPTION,
    always: false,
    modified: null,
    notes: [],
  };
  return { ...topic, notes: [...topic.notes, ...notes] };
}

/** Why the legacy file must stay: fewer lines were written than it holds. */
export function importShortfall(
  file: string,
  written: number,
  text: string | null,
): string | null {
  const read = text === null ? 0 : legacyLines(text).length;
  return written < read
    ? `kept ${file}: wrote ${written} of its ${read} lines; nothing deleted`
    : null;
}
