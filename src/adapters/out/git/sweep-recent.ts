// Whether a file in a worktree changed recently, for the worktree sweep. git's
// own files, `node_modules` and tool caches aside. It only reads; a folder
// that cannot be read counts as changed.
import { existsSync } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";

export const RECENT_MS = 86_400_000;

/** Folders a tool fills, too large or too often written to say anything. */
const SKIPPED = new Set([
  "node_modules",
  ".venv",
  "__pycache__",
  ".pytest_cache",
  ".mypy_cache",
  ".ruff_cache",
  ".cache",
  ".turbo",
  ".vite",
]);

// Folders removed as rebuildable, where a person can still have left a file.
const BUILT = new Set(["build", "dist", "coverage"]);
const ENV_FILE = /^\.env(\..+)?$/;
const inBuilt = (folder: string) => folder.split(sep).some((f) => BUILT.has(f));

/**
 * Why the folder `dir` must stay: something in it changed within `periodMs`
 * before `now` (epoch ms), or it could not be read. Null when neither.
 */
export async function recentChange(
  dir: string,
  now: number,
  periodMs: number = RECENT_MS,
): Promise<string | null> {
  const reason = (path: string) => {
    const name = relative(dir, path) || "the folder itself";
    return `changed in the last ${Math.round(periodMs / 3_600_000)} h: ${name}`;
  };
  // A file moved in or copied with its old time still has a new ctime.
  const recent = async (path: string) => {
    const { mtimeMs, ctimeMs } = await lstat(path);
    return Math.max(mtimeMs, ctimeMs) > now - periodMs;
  };
  try {
    if (await recent(dir)) return reason(dir);
    const folders = [dir];
    // The list grows while it is walked. Links are not followed.
    for (const folder of folders) {
      for (const entry of await readdir(folder, { withFileTypes: true })) {
        // git's own: a folder in a repository, a file in a worktree.
        const path = join(folder, entry.name);
        if (entry.name === ".git") {
          // Elsewhere git status lists it, unless an ignored folder holds it.
          if (!inBuilt(relative(dir, folder))) continue;
          return `holds a repository of its own: ${relative(dir, path)}`;
        }
        if (entry.isDirectory() && SKIPPED.has(entry.name)) continue;
        if (ENV_FILE.test(entry.name) && inBuilt(relative(dir, folder))) {
          return `holds ${relative(dir, path)}, which a build does not make`;
        }
        if (await recent(path)) return reason(path);
        if (entry.isDirectory()) folders.push(path);
      }
    }
    return null;
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    return `cannot tell whether a file changed recently: ${why}`;
  }
}

/** Why a file that changed lately keeps the folder; one not there has none. */
export const recentIn = async (dir: string, now: number) =>
  existsSync(dir) ? recentChange(dir, now) : null;
