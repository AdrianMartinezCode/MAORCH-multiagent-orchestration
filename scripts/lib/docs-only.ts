// Whether a branch changes only what `pnpm check:docs` covers (ADR 0211). The
// markdown of agents, teams, workflows and the like is behaviour, so not here.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

/** A docs-only file by its path alone; `package.json` depends on the change. */
export const isDocsFile = (path: string): boolean =>
  /^(?:[^/]+\.md|docs\/.+|web\/index\.html)$/.test(path);

type Git = (...args: string[]) => string;

function withoutMetadata(text: string): unknown {
  const { name, description, repository, ...rest } = JSON.parse(text);
  return rest;
}

/** Whether every version of `package.json` differs in metadata only. */
function onlyMetadata(git: Git, base: string, root: string): boolean {
  try {
    const before = withoutMetadata(git("show", `${base}:package.json`));
    return [
      git("show", "HEAD:package.json"),
      git("show", ":package.json"),
      readFileSync(join(root, "package.json"), "utf8"),
    ].every((text) => isDeepStrictEqual(withoutMetadata(text), before));
  } catch {
    // Added, deleted or unreadable.
    return false;
  }
}

/**
 * The changed files of the checkout at `root` that are outside the docs-only
 * set, against its merge base with `origin/main`: committed, staged, unstaged
 * and untracked. Throws when git cannot tell.
 */
export function outsideDocsOnly(root: string): string[] {
  const git: Git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
      maxBuffer: 64 * 1024 * 1024,
    });
  const list = (...args: string[]) =>
    git(...args, "-z")
      .split("\0")
      .filter(Boolean);
  // A rename counts as its old path deleted and its new path added.
  const diff = (...args: string[]) =>
    list("diff", "--name-only", "--no-renames", ...args);
  const base = git("merge-base", "HEAD", "origin/main").trim();
  const changed = new Set([
    ...diff(base, "HEAD"),
    ...diff("--cached"),
    ...diff(),
    ...list("ls-files", "--others", "--exclude-standard"),
  ]);
  return [...changed]
    .filter((file) =>
      file === "package.json"
        ? !onlyMetadata(git, base, root)
        : !isDocsFile(file),
    )
    .sort();
}
