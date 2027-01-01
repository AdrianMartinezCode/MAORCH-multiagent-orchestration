// `pnpm cli memory import`: moves the old MEMORY.md into scoped topics
// (ADR 0125). The rules are in `domain/model/memory-import.ts`.
import { join } from "node:path";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { Repositories } from "../../../ports/store/store.ts";
import {
  IMPORTED_TOPIC,
  type ImportPlan,
  importShortfall,
  planImport as plan,
  repoKeys,
  repoPaths,
  withImported,
} from "../domain/model/memory-import.ts";
import { memoryFiles, readLegacy, readTopic, writeTopic } from "./files.ts";
import { projectKey } from "./names.ts";

export {
  IMPORTED_DESCRIPTION,
  IMPORTED_TOPIC,
  type ImportPlan,
} from "../domain/model/memory-import.ts";

const MANY_TASKS = 1_000_000;

/** Every task workspace and agent workspace, as absolute paths. */
export function knownRepos(
  store: Pick<Repositories, "tasks">,
  specs: AgentSpec[],
): string[] {
  return repoPaths([
    ...store.tasks.list({ limit: MANY_TASKS }).map((t) => t.workspace),
    ...specs.map((s) => s.workspace),
  ]);
}

/** Key → repo path for every task workspace and agent workspace. */
export function knownKeys(
  store: Pick<Repositories, "tasks">,
  specs: AgentSpec[],
): Map<string, string> {
  return repoKeys(knownRepos(store, specs));
}

/** Which legacy lines go to which scope; null when there is no legacy file. */
export function planImport(
  agentDir: string,
  keys: Map<string, string>,
): ImportPlan | null {
  const legacy = readLegacy(agentDir);
  return legacy
    ? plan(join(agentDir, "memory", "MEMORY.md"), legacy.notes, keys)
    : null;
}

/** Appends notes to the `imported` topic in `dir`; returns how many of them the file now holds. */
function addImported(dir: string, notes: string[]): number {
  if (notes.length === 0) return 0;
  const existing = readTopic(dir, IMPORTED_TOPIC);
  writeTopic(dir, withImported(existing, notes));
  const after = readTopic(dir, IMPORTED_TOPIC)?.notes.length ?? 0;
  return after - (existing?.notes.length ?? 0);
}

/**
 * Writes the plan's topics, then deletes the legacy file and its empty
 * folder; throws and keeps the file when fewer lines were written than read.
 */
export function applyImport(agentMemDir: string, planned: ImportPlan): void {
  let written = addImported(join(agentMemDir, "role"), planned.role);
  for (const p of planned.projects) {
    const key = projectKey(agentMemDir, p.path, { create: true });
    written += addImported(join(agentMemDir, "projects", key), p.notes);
  }
  const lost = importShortfall(
    planned.file,
    written,
    memoryFiles().readLegacyText(planned.file),
  );
  if (lost) throw new Error(lost);
  memoryFiles().removeLegacy(planned.file);
}
