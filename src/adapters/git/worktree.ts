import { execFileSync } from "node:child_process";
import {
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { AgentId } from "../../core/domain/types.ts";
import { threadOfPart } from "../../core/domain/worktree-sweep.ts";

export const git = (cwd: string, args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();

/** Separates agent and thread in an instance worktree's name (ADR 0051); agent ids never hold it. */
const AT = "@";

/** A thread id that can name a folder and a branch: letters, digits, `_` and `-`. */
const SAFE_THREAD = /^[A-Za-z0-9][\w-]{0,63}$/;

/**
 * A task's thread `task:<id>` (ADR 0065) names its worktree `task@<id>`:
 * other thread ids never hold `@`, so the name reads back unambiguously.
 */
const TASK_THREAD = "task:";
const TASK_NAME = `task${AT}`;

/** The thread's part of a worktree name, or null when it cannot name one. */
function threadPart(thread: string): string | null {
  if (SAFE_THREAD.test(thread)) return thread;
  const id = thread.startsWith(TASK_THREAD)
    ? thread.slice(TASK_THREAD.length)
    : null;
  return id !== null && SAFE_THREAD.test(id) ? `${TASK_NAME}${id}` : null;
}

/** Where a worktree lives and which branch it is on. */
export type WorktreeName = { folder: string; branch: string };

/**
 * The worktree of an agent (ADR 0024), or of one instance of it when
 * `thread` is given (ADR 0051): `<agent>@<thread>` on `agent/<agent>@<thread>`,
 * next to (not inside) the agent's own, so its branch never clashes with
 * `agent/<agent>`.
 */
export function worktreeName(agent: AgentId, thread?: string): WorktreeName {
  if (thread === undefined) {
    return { folder: agent, branch: `agent/${agent}` };
  }
  const part = threadPart(thread);
  if (part === null) {
    throw new Error(
      `thread id '${thread}' cannot name a worktree (letters, digits, _ and - only)`,
    );
  }
  const name = `${agent}${AT}${part}`;
  return { folder: name, branch: `agent/${name}` };
}

/** Folders the sweep of this process is removing right now. */
const removing = new Set<string>();

/**
 * A removal under way, in a file next to the folder: other processes see it,
 * and one left by a killed process says what to restore.
 */
type Removal = { pid: number; repo: string; path: string };

const MARKER = /^\.removing-.*\.json$/;
const markerPath = (worktreesDir: string, folder: string) =>
  join(worktreesDir, `.removing-${folder}.json`);

/**
 * Refuses `folder` in `ensureWorktree` until the returned function is called;
 * with `at`, in other processes too.
 */
export function markRemoving(
  folder: string,
  at?: { repo: string; path: string },
): () => void {
  const marker = at && markerPath(dirname(at.path), folder);
  if (at && marker) {
    const removal: Removal = { pid: process.pid, ...at };
    // Renamed into place, so that no one reads half of it.
    writeFileSync(`${marker}.tmp`, JSON.stringify(removal));
    renameSync(`${marker}.tmp`, marker);
  }
  removing.add(folder);
  return () => {
    removing.delete(folder);
    if (marker) rmSync(marker, { force: true });
  };
}

function alive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Makes a worktree whole again after its removal was killed. */
function restore({ repo, path }: Removal): void {
  if (!existsSync(path)) return;
  const listed = git(repo, ["worktree", "list", "--porcelain"]).split("\n");
  // Git no longer records it: what is left stays as it is.
  if (!listed.includes(`worktree ${path}`)) return;
  const link = join(path, ".git");
  if (!existsSync(link)) {
    try {
      git(repo, ["worktree", "repair", path]);
    } catch (error) {
      // It rewrites the file and may still exit 1.
      if (!existsSync(link)) throw error;
    }
  }
  // Without its own `.git`, git would read the repository around it.
  if (!existsSync(link)) throw new Error(`${path} has no .git file`);
  // Creates the files that are missing, and writes over none.
  try {
    git(path, ["checkout-index", "--all", "--quiet"]);
  } catch (error) {
    // It also fails on a file that is there with other content, which stays.
    if (git(path, ["ls-files", "--deleted"]) !== "") throw error;
  }
}

/**
 * False while a live process removes the marker's folder. A marker a dead one
 * left is dropped once its folder is restored; throws, and keeps it, when that
 * fails.
 */
function settleRemoval(marker: string): boolean {
  if (!existsSync(marker)) return true;
  let removal: Removal | null = null;
  try {
    removal = JSON.parse(readFileSync(marker, "utf8")) as Removal;
  } catch {
    // Not one of ours to act on.
  }
  if (removal) {
    if (alive(removal.pid)) return false;
    restore(removal);
  }
  rmSync(marker, { force: true });
  return true;
}

/** Restores every worktree a killed sweep left half removed. */
export function repairRemovals(worktreesDir: string): void {
  if (!existsSync(worktreesDir)) return;
  for (const name of readdirSync(worktreesDir)) {
    if (!MARKER.test(name)) continue;
    try {
      settleRemoval(join(worktreesDir, name));
    } catch {
      // The marker stays: a later sweep or turn tries again.
    }
  }
}

/**
 * The agent's own git worktree (ADR 0024), or the instance's for an
 * instantiated agent's thread (ADR 0051), created from `workspace` on first
 * use and reused after. Throws when `workspace` is not a git repo or the
 * thread id is not safe.
 */
export function ensureWorktree(
  agent: AgentId,
  workspace: string,
  worktreesDir: string,
  thread?: string,
): string {
  const { folder, branch } = worktreeName(agent, thread);
  const path = resolve(join(worktreesDir, folder));
  // The turn that asked is released and tries again.
  if (
    removing.has(folder) ||
    !settleRemoval(markerPath(resolve(worktreesDir), folder))
  ) {
    throw new Error(`worktree ${folder} is being removed by the sweep`);
  }
  if (existsSync(join(path, ".git"))) return path;
  try {
    git(workspace, ["rev-parse", "--git-dir"]);
  } catch {
    throw new Error(`workspace ${workspace} is not a git repository`);
  }
  const exists = git(workspace, ["branch", "--list", branch]) !== "";
  git(workspace, [
    "worktree",
    "add",
    path,
    ...(exists ? [branch] : ["-b", branch]),
  ]);
  return path;
}

/** The instance worktrees in `worktreesDir`, from their folder names. */
export function instanceWorktrees(
  worktreesDir: string,
): { agent: AgentId; thread: string; path: string; branch: string }[] {
  if (!existsSync(worktreesDir)) return [];
  return readdirSync(worktreesDir, { withFileTypes: true }).flatMap((e) => {
    const at = e.name.indexOf(AT);
    if (!e.isDirectory() || at <= 0) return [];
    const agent = e.name.slice(0, at);
    return [
      {
        agent,
        thread: threadOfPart(e.name.slice(at + 1)),
        path: resolve(join(worktreesDir, e.name)),
        branch: `agent/${e.name}`,
      },
    ];
  });
}
