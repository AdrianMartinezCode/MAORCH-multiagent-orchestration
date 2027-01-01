// What the worktree and branch sweep reads from a repository on this machine
// (docs/plan/worktree-sweep/spec.md). Nothing here pushes, deletes or moves a
// ref. Every failure rejects, never reads as empty.
import { existsSync } from "node:fs";
import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import { join } from "node:path";
import type {
  LocalRepo,
  WorktreeState,
} from "../../../core/worktree/domain/model/repo-facts.ts";
import { git, line } from "./sweep-exec.ts";

export const HEADS = "refs/heads/";

/** What git keeps in a worktree's git dir while an operation is unfinished. */
const OPERATIONS = [
  ["MERGE_HEAD", "merge"],
  ["CHERRY_PICK_HEAD", "cherry-pick"],
  ["REVERT_HEAD", "revert"],
  ["sequencer", "cherry-pick or revert"],
  ["rebase-merge", "rebase"],
  ["rebase-apply", "rebase"],
  ["BISECT_LOG", "bisect"],
] as const;

const absent =
  <T>(fallback: T) =>
  (error: NodeJS.ErrnoException): T => {
    if (error.code === "ENOENT") return fallback;
    throw error;
  };

/** An operation left half done, and refs of the worktree's own. */
async function ownState(path: string): Promise<string[]> {
  const gitDir = await line(path, ["rev-parse", "--absolute-git-dir"]);
  const unfinished = OPERATIONS.flatMap(([file, what]) =>
    existsSync(join(gitDir, file)) ? [`an unfinished ${what}`] : [],
  );
  const refs = await git(path, [
    "for-each-ref",
    "--format=%(refname)",
    "refs/worktree/",
    "refs/rewritten/",
  ]);
  const [first] = refs.split("\n");
  return [
    ...unfinished,
    ...(first ? [`it has refs of its own: ${first}`] : []),
  ];
}

/**
 * The branches a rebase or bisect in any worktree of the repo works on: git
 * lists such a worktree as detached, so the branch looks checked out nowhere.
 */
export async function branchesInOperations(
  commonDir: string,
): Promise<Set<string>> {
  const linked = join(commonDir, "worktrees");
  const names = await readdir(linked).catch(absent<string[]>([]));
  const branches = new Set<string>();
  for (const dir of [commonDir, ...names.map((n) => join(linked, n))]) {
    for (const file of [
      "rebase-merge/head-name",
      "rebase-apply/head-name",
      "BISECT_START",
      // `rebase --update-refs`: each branch it moves at its end, and two shas.
      "rebase-merge/update-refs",
    ]) {
      const text = await readFile(join(dir, file), "utf8").catch(absent(""));
      for (const ref of text.split("\n")) {
        branches.add(ref.trim().replace(/^refs\/heads\//, ""));
      }
    }
  }
  return branches;
}

/** The git common dir of the repo `dir` is in. */
export function repoOf(dir: string): Promise<string> {
  return line(dir, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
}

/** A repo's worktrees and local branches. */
export async function readRepo(dir: string): Promise<LocalRepo> {
  const commonDir = await repoOf(dir);
  const worktrees: LocalRepo["worktrees"] = [];
  const list = await git(commonDir, ["worktree", "list", "--porcelain", "-z"]);
  for (const field of list.split("\0")) {
    const space = field.indexOf(" ");
    const key = space < 0 ? field : field.slice(0, space);
    const value = space < 0 ? "" : field.slice(space + 1);
    if (key === "worktree") {
      worktrees.push({
        path: value,
        head: null,
        branch: null,
        locked: false,
      });
    }
    const entry = worktrees.at(-1);
    if (!entry) continue;
    if (key === "HEAD" && !/^0+$/.test(value)) entry.head = value;
    if (key === "branch") entry.branch = value.slice(HEADS.length);
    if (key === "locked") entry.locked = true;
  }
  const refs = await git(commonDir, [
    "for-each-ref",
    "--format=%(objectname) %(refname)",
    HEADS,
  ]);
  const branches = refs
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => {
      const [sha = "", ref = ""] = l.split(" ");
      return { name: ref.slice(HEADS.length), sha };
    });
  return { commonDir, worktrees, branches };
}

/**
 * Tracked files `git status` is told not to look at (assume-unchanged,
 * skip-worktree) that are on disk and differ from the index. A missing one
 * holds nothing to lose; one that cannot be compared counts as different.
 */
async function hiddenChanges(path: string): Promise<string[]> {
  const tagged = await git(path, ["ls-files", "-v", "-z"]);
  // `S` is skip-worktree; a lowercase tag is assume-unchanged.
  const flagged = new Set(
    tagged.split("\0").flatMap((e) => (/^[a-zS] /.test(e) ? [e.slice(2)] : [])),
  );
  if (flagged.size === 0) return [];
  const differ: string[] = [];
  const files: { file: string; blob: string }[] = [];
  const staged = await git(path, ["ls-files", "-s", "-z"]);
  for (const entry of staged.split("\0")) {
    const tab = entry.indexOf("\t");
    const file = entry.slice(tab + 1);
    if (!flagged.has(file)) continue;
    const [mode = "", blob = ""] = entry.slice(0, tab).split(" ");
    const stats = await lstat(join(path, file)).catch((error) => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    });
    if (!stats) continue;
    // `--stdin-paths` reads lines and unquotes one that starts with a quote.
    if (!stats.isFile() || !mode.startsWith("100") || /^"|\n/.test(file)) {
      differ.push(file);
    } else {
      files.push({ file, blob });
    }
  }
  if (files.length > 0) {
    const hashes = await git(
      path,
      ["hash-object", "--stdin-paths"],
      files.map((f) => `${f.file}\n`).join(""),
    );
    const now = hashes.split("\n");
    differ.push(
      ...files.filter((f, i) => now[i] !== f.blob).map((f) => f.file),
    );
  }
  return differ;
}

/** What a worktree folder holds; rejects when the folder is not itself a worktree. */
export async function readWorktree(path: string): Promise<WorktreeState> {
  // A folder without its own `.git` would read as the repo around it.
  const top = await line(path, ["rev-parse", "--show-toplevel"]);
  if ((await realpath(top)) !== (await realpath(path))) {
    throw new Error(`${path} is not a git worktree`);
  }
  const out = await git(path, [
    "status",
    "--porcelain=v2",
    "--branch",
    "-z",
    "--untracked-files=all",
    "--ignored=matching",
    "--ignore-submodules=none",
  ]);
  const state: WorktreeState = {
    head: null,
    branch: null,
    changed: [],
    untracked: [],
    ignored: [],
    own: await ownState(path),
  };
  const after = (entry: string, fields: number) =>
    entry.split(" ").slice(fields).join(" ");
  const entries = out.split("\0");
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i] ?? "";
    if (entry.startsWith("# branch.oid ")) {
      const oid = after(entry, 2);
      state.head = oid === "(initial)" ? null : oid;
    } else if (entry.startsWith("# branch.head ")) {
      const name = after(entry, 2);
      state.branch = name === "(detached)" ? null : name;
    } else if (entry.startsWith("1 ")) {
      state.changed.push(after(entry, 8));
    } else if (entry.startsWith("2 ")) {
      state.changed.push(after(entry, 9));
      i++; // the path it was renamed from
    } else if (entry.startsWith("u ")) {
      state.changed.push(after(entry, 10));
    } else if (entry.startsWith("? ")) {
      state.untracked.push(entry.slice(2));
    } else if (entry.startsWith("! ")) {
      state.ignored.push(entry.slice(2));
    }
  }
  for (const file of await hiddenChanges(path)) {
    if (!state.changed.includes(file)) state.changed.push(file);
  }
  state.ignored = await openData(path, state.ignored);
  return state;
}

/** git names an ignored `data/` as a whole, but what is in it decides. */
async function openData(path: string, ignored: string[]): Promise<string[]> {
  if (!ignored.includes("data/")) return ignored;
  const entries = await readdir(join(path, "data"), { withFileTypes: true });
  return [
    ...ignored.filter((p) => p !== "data/"),
    ...entries.map((e) => `data/${e.name}${e.isDirectory() ? "/" : ""}`),
  ];
}

/** The committer time of each commit, epoch ms. */
export async function commitTimes(
  dir: string,
  shas: readonly string[],
): Promise<Map<string, number>> {
  const out = await git(
    dir,
    ["log", "--no-walk", "--no-show-signature", "--format=%H %ct", "--stdin"],
    shas.map((sha) => `${sha}\n`).join(""),
  );
  return new Map(
    out
      .split("\n")
      .filter((l) => l !== "")
      .map((l) => {
        const [sha = "", time] = l.split(" ");
        return [sha, Number(time) * 1000];
      }),
  );
}

/** Which of `shas` are commits this clone has. */
export async function presentCommits(
  dir: string,
  shas: Iterable<string>,
): Promise<Set<string>> {
  const out = await git(
    dir,
    ["cat-file", "--batch-check=%(objectname) %(objecttype)"],
    [...new Set(shas)].map((sha) => `${sha}\n`).join(""),
  );
  return new Set(
    out.split("\n").flatMap((l) => {
      const [sha = "", type] = l.split(" ");
      return type === "commit" ? [sha] : [];
    }),
  );
}
