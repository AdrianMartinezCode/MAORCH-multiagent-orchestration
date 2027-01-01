// Brings back the tracked files that a cut-short or killed `git worktree
// remove` deleted (ADR 0207): each one comes back whole, or not at all. A full
// disk can leave a file empty or short, so nothing is written into the
// worktree: files are checked out next to it, read back, and linked in.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  rmSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { environment } from "./sweep-facts.ts";

/** A filter that hangs must not hang the server for ever. */
const TIMEOUT_MS = 600_000;
/** Enough for the index of a large repository. */
const MAX_OUTPUT = 256 * 1024 * 1024;
/** How many files one `hash-object` reads, well within a command line. */
const BATCH = 200;
/** A submodule: a folder in the worktree, with no content of its own. */
const GITLINK = "160000";

type Entry = { name: string; mode: string; sha: string };

const git = (cwd: string, args: string[], input: string | Buffer = "") =>
  execFileSync("git", args, {
    cwd,
    input,
    env: environment(),
    encoding: "utf8",
    stdio: "pipe",
    timeout: TIMEOUT_MS,
    killSignal: "SIGKILL",
    maxBuffer: MAX_OUTPUT,
  });

const fields = (output: string) => output.split("\0").filter(Boolean);

/** The index entries of the tracked files that are not in the worktree. */
function missingFiles(path: string): Entry[] {
  // A set, as an unmerged file is listed once for each stage.
  const names = new Set(fields(git(path, ["ls-files", "--deleted", "-z"])));
  if (names.size === 0) return [];
  const index = new Map(
    fields(git(path, ["ls-files", "--stage", "-z"])).map((line) => {
      const tab = line.indexOf("\t");
      const [mode = "", sha = "", stage] = line.slice(0, tab).split(" ");
      const name = line.slice(tab + 1);
      return [name, { name, mode, sha: stage === "0" ? sha : "" }];
    }),
  );
  return [...names].map(
    (name) => index.get(name) ?? { name, mode: "", sha: "" },
  );
}

/** Throws unless every file in `staging` holds what the index says. */
function verify(path: string, staging: string, entries: Entry[]): void {
  const files: Entry[] = [];
  const wrong = ({ name }: Entry) =>
    new Error(`${name} was not checked out with the content git expects`);
  for (const entry of entries) {
    const file = join(staging, entry.name);
    const there = lstatSync(file, { throwIfNoEntry: false });
    if (!there) throw wrong(entry);
    if (entry.mode === GITLINK) continue;
    if (!there.isSymbolicLink()) {
      files.push(entry);
      continue;
    }
    const target = readlinkSync(file, { encoding: "buffer" });
    const sha = git(path, ["hash-object", "--stdin"], target).trim();
    if (sha !== entry.sha) throw wrong(entry);
  }
  for (let start = 0; start < files.length; start += BATCH) {
    const batch = files.slice(start, start + BATCH);
    const paths = batch.map(({ name }) => join(staging, name));
    const raw = git(path, ["hash-object", "--no-filters", "--", ...paths]);
    const shas = raw.split("\n");
    for (const [i, entry] of batch.entries()) {
      if (shas[i] === entry.sha) continue;
      // Line endings and filters change the bytes: as git would add it.
      const file = join(staging, entry.name);
      const args = ["hash-object", `--path=${entry.name}`, "--", file];
      if (git(path, args).trim() !== entry.sha) throw wrong(entry);
    }
  }
}

/** Makes the folders of `name` in `root`, never going through a link. */
function makeFolders(root: string, name: string): void {
  let at = root;
  for (const part of name.split("/").slice(0, -1)) {
    at = join(at, part);
    const there = lstatSync(at, { throwIfNoEntry: false });
    if (!there) mkdirSync(at);
    else if (!there.isDirectory()) throw new Error(`${at} is not a folder`);
  }
}

/** Puts the checked out file in its place; what is there already stays. */
function place(staging: string, path: string, { name, mode }: Entry): void {
  makeFolders(path, name);
  const to = join(path, name);
  try {
    if (mode === GITLINK) mkdirSync(to);
    // Never replaces, unlike a rename, and writes no content.
    else linkSync(join(staging, name), to);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
}

/** Checks `entries` out next to the worktree, and puts them in when all are whole. */
function bringBack(path: string, entries: Entry[]): void {
  // Next to the worktree, so on its filesystem, as a link needs.
  const staging = mkdtempSync(join(dirname(path), ".restore-"));
  try {
    const names = entries.map(({ name }) => `${name}\0`).join("");
    const args = ["checkout-index", `--prefix=${staging}/`, "-z", "--stdin"];
    git(path, args, names);
    verify(path, staging, entries);
    for (const entry of entries) place(staging, path, entry);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

/**
 * A `.gitattributes` decides how the files below it are written, so it comes
 * back before them, an outer one before an inner one.
 */
const turn = ({ name }: Entry) =>
  basename(name) === ".gitattributes"
    ? name.split("/").length
    : Number.MAX_SAFE_INTEGER;

/**
 * Repairs the `.git` file of the worktree at `path` and creates the tracked
 * files that are missing, writing over none. Throws when any of them could not
 * be brought back with its content; a later call tries again.
 */
export function restoreTracked(repo: string, path: string): void {
  let repair = "";
  try {
    // Rewrites a `.git` file that is missing or broken, and may still exit 1.
    git(repo, ["worktree", "repair", path]);
  } catch (error) {
    repair = (error as Error).message;
  }
  // Without its own `.git`, git would read the repository around it.
  if (!existsSync(join(path, ".git"))) {
    throw new Error(`${path} has no .git file (${repair})`);
  }
  const entries = missingFiles(path);
  for (const now of [...new Set(entries.map(turn))].sort((a, b) => a - b)) {
    bringBack(
      path,
      entries.filter((entry) => turn(entry) === now),
    );
  }
}
