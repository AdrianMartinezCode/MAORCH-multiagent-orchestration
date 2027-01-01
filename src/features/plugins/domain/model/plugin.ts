// What the plugin registry holds and its rules (ADR 0154, decisions 5 and 6).
// Pure: the registry file and the repos on disk are the adapters'.
import { resolve } from "node:path";
import { within } from "../../../../core/plugin/domain/model/plugin-code.ts";
import { localName } from "../../../../core/plugin/domain/model/plugin-id.ts";
import {
  PLUGIN_DIR,
  type PluginRoot,
} from "../../../../core/plugin/domain/model/plugin-root.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { TaskChange } from "../../../../core/task/domain/model/task-change.ts";
import { BadWorkspaceError } from "../errors/bad-workspace.error.ts";
import { BrokenPluginError } from "../errors/broken-plugin.error.ts";
import { DuplicatePluginError } from "../errors/duplicate-plugin.error.ts";
import { NotGitRepoError } from "../errors/not-git-repo.error.ts";
import { OpenPluginTasksError } from "../errors/open-plugin-tasks.error.ts";
import { OutsideHomeError } from "../errors/outside-home.error.ts";
import { UnknownPluginError } from "../errors/unknown-plugin.error.ts";

/** One line of `data/plugins.json`: a repo this server loads a plugin from. */
export type PluginEntry = {
  /** The manifest's id when it was registered; unique. */
  readonly id: string;
  /** The repo's folder, absolute. */
  readonly path: string;
  readonly enabled: boolean;
  /** The hash of the plugin's code the human trusted; "" while untrusted. */
  readonly trustedHash: string;
  /** Allowed workspaces, absolute; the repo itself by default. */
  readonly workspaces: readonly string[];
  readonly addedAt: string;
};

/** Whether the plugin's code is trusted: none pinned, the pinned one, or one that no longer matches. */
export type Trust = "none" | "current" | "stale";

/** What the disk holds of a registered repo: its folder and its plugin.md. */
export type RepoPresence = {
  readonly repo: boolean;
  readonly manifest: boolean;
};

/** The folder a repo's plugin lives in. */
export const definitionsDirOf = (repo: string): string =>
  `${repo.replace(/\/+$/, "")}/${PLUGIN_DIR}`;

export const manifestPathOf = (repo: string): string =>
  `${definitionsDirOf(repo)}/plugin.md`;

/** Why the entry loads nothing (its repo moved or lost its plugin.md), or null. */
export function brokenReason(
  entry: PluginEntry,
  found: RepoPresence,
): string | null {
  if (!found.repo) return `repo not found at ${entry.path}`;
  return found.manifest ? null : `${manifestPathOf(entry.path)} not found`;
}

/** The root the stack loads for an entry, with the hash the human trusted. */
export const rootOf = (entry: PluginEntry, serverRoot: string): PluginRoot => ({
  definitionsDir: definitionsDirOf(entry.path),
  repoDir: entry.path,
  serverRoot,
  ...(entry.trustedHash && { trustedHash: entry.trustedHash }),
});

/** The entry with `id`, or a refusal. */
export function entryOf(entries: PluginEntry[], id: string): PluginEntry {
  const entry = entries.find((e) => e.id === id);
  if (!entry) throw new UnknownPluginError(`no plugin '${id}'`);
  return entry;
}

/** The entries with the one of `entry.id` replaced. */
export const withEntry = (
  entries: PluginEntry[],
  entry: PluginEntry,
): PluginEntry[] => entries.map((e) => (e.id === entry.id ? entry : e));

export const withoutEntry = (
  entries: PluginEntry[],
  id: string,
): PluginEntry[] => entries.filter((e) => e.id !== id);

export function requireGitRepo(path: string, isGitRepo: boolean): void {
  if (isGitRepo) return;
  throw new NotGitRepoError(path);
}

export function requireInsideHome(path: string, insideHome: boolean): void {
  if (insideHome) return;
  throw new OutsideHomeError(path);
}

/** The allowed workspaces, absolute: `requested` (default the repo), each inside `repo`. */
export function workspacesIn(repo: string, requested?: string[]): string[] {
  return (requested?.length ? requested : ["."]).map((w) => {
    const abs = resolve(repo, w);
    if (!within(repo, abs)) throw new BadWorkspaceError(w, repo);
    return abs;
  });
}

/** The new, untrusted entry; one id and one plugin per repo. */
export function registration(
  entries: PluginEntry[],
  req: { id: string; path: string; workspaces: string[]; at: number },
): PluginEntry {
  const same = entries.find((e) => e.id === req.id || e.path === req.path);
  if (same) {
    throw new DuplicatePluginError(
      same.id === req.id
        ? `a plugin with id '${req.id}' is already registered from ${same.path}`
        : `${req.path} is already registered as '${same.id}': one plugin per repo`,
    );
  }
  return {
    id: req.id,
    path: req.path,
    enabled: true,
    trustedHash: "",
    workspaces: req.workspaces,
    addedAt: new Date(req.at).toISOString(),
  };
}

/** Trust pins the code of a repo that is there. */
export function requireRepoToTrust(entry: PluginEntry, exists: boolean): void {
  if (exists) return;
  throw new BrokenPluginError(entry.id, entry.path);
}

/** The error of a task cancelled by a removal, and of its subtasks. */
export const PLUGIN_REMOVED = "plugin removed";

/** The ids of the open tasks of the plugin's agents. */
export const openPluginTasks = (
  tasks: Pick<Task, "id" | "agent" | "state">[],
  plugin: string,
): string[] =>
  tasks
    .filter(
      (t) => localName(plugin, t.agent) !== undefined && !Task.isFinal(t.state),
    )
    .map((t) => t.id);

/** A plugin with open tasks is removed only by force. */
export function requireRemovable(
  plugin: string,
  open: string[],
  force: boolean | undefined,
): void {
  if (open.length === 0 || force) return;
  throw new OpenPluginTasksError(plugin, open);
}

/** What a removal does to those tasks. */
export const removalChanges = (open: string[]): TaskChange[] =>
  open.map((taskId) => ({
    op: "cancel",
    taskId,
    by: "human",
    reason: PLUGIN_REMOVED,
  }));
