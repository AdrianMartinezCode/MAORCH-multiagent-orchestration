// What in a worktree keeps its folder (docs/plan/worktree-sweep/spec.md).

import { basename } from "node:path";
import type { WorktreeState } from "./repo-facts.ts";

/**
 * Folders only a tool writes to. They ignore themselves, so git lists what is
 * in them one by one.
 */
const TOOL_CACHES = [
  "__pycache__",
  ".pytest_cache",
  ".mypy_cache",
  ".ruff_cache",
];
/** Ignored folders and files a build makes again. */
const REBUILDABLE = new Set([
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".venv",
  ...TOOL_CACHES,
  ".cache",
  ".turbo",
  ".vite",
  ".eslintcache",
]);
/**
 * What is not in git but must outlive the folder: run reports, and the
 * screenshots of e2e runs. It is moved aside before the folder is removed.
 */
const MOVED_ASIDE = ["runs/", "data/browser/"];
export const movedAside = (path: string) =>
  MOVED_ASIDE.some((prefix) => path.startsWith(prefix));

/**
 * Anything below a tool cache, a rebuildable folder git ignores as a whole, or
 * a known cache file. A file listed on its own inside another such folder may
 * be anything, such as a `.env` in a tracked `build/`.
 */
const rebuildable = (path: string) =>
  // Nothing in `data/` is made again by a build.
  !path.startsWith("data/") &&
  (path
    .split("/")
    .slice(0, -1)
    .some((folder) => TOOL_CACHES.includes(folder)) ||
    (path.endsWith("/")
      ? REBUILDABLE.has(basename(path))
      : path.endsWith(".tsbuildinfo") || basename(path) === ".eslintcache"));

const some = (list: readonly string[]) =>
  list.length > 3
    ? `${list.slice(0, 3).join(", ")} and ${list.length - 3} more`
    : list.join(", ");

/** A task that timed out or stalled keeps its folder and branch. */
export const KEPT_TASK = "its task timed out or stalled";

/** Its HEAD reflog, own refs and unfinished work cannot be read then. */
export const MISSING_FOLDER =
  "the folder is missing (moved, or its drive is not mounted): git's record and the branch are kept";

/** What in the worktree keeps the folder, even when its commits are safe. */
export function folderBlockers(
  status: WorktreeState,
  locked: boolean,
): string[] {
  const untracked = status.untracked.filter((p) => !movedAside(p));
  const ignored = status.ignored.filter(
    (p) => !movedAside(p) && !rebuildable(p),
  );
  return [
    ...(locked ? ["the worktree is locked"] : []),
    ...status.own,
    ...(status.changed.length > 0
      ? [`uncommitted changes in ${some(status.changed)}`]
      : []),
    ...(untracked.length > 0 ? [`untracked files ${some(untracked)}`] : []),
    ...(ignored.length > 0 ? [`ignored files ${some(ignored)}`] : []),
  ];
}
