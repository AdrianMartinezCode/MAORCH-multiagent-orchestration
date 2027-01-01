// What the worktree and branch sweep reads before it publishes anything: which
// commits and names a push would put on `origin` for the first time.
import { basename, dirname } from "node:path";
import type { OutgoingCommit } from "../../../core/worktree/domain/model/push-scan.ts";
import type {
  Branch,
  RemoteFacts,
} from "../../../core/worktree/domain/model/repo-facts.ts";
import { git } from "./sweep-exec.ts";
import { presentCommits } from "./sweep-local-facts.ts";

/** The commits of `tips` that the default branch does not reach. */
export async function notOnDefault(
  dir: string,
  remote: RemoteFacts,
  tips: readonly string[],
): Promise<Set<string>> {
  const present = await presentCommits(dir, [...tips, remote.defaultSha]);
  const known = tips.filter((sha) => present.has(sha));
  if (known.length === 0) return new Set();
  // Without it, all of history would read as not on it.
  if (!present.has(remote.defaultSha)) {
    throw new Error("origin's default branch is not in this clone");
  }
  const revs = [...new Set(known), `^${remote.defaultSha}`].join("\n");
  const out = await git(dir, ["rev-list", "--stdin"], `${revs}\n`);
  return new Set(out.split("\n").filter(Boolean));
}

/**
 * For each of `tips`, the commits of its own that a push of it would publish,
 * the nearest first: those that no live remote ref and no branch of
 * `ownBranches` reaches. What such a branch reaches is not the tip's own work:
 * a worktree starts at the workspace's HEAD, pushed or not. Read for all tips
 * at once.
 */
export async function unpublishedCommits(
  dir: string,
  remote: RemoteFacts,
  tips: readonly string[],
  ownBranches: readonly Branch[],
): Promise<(tip: string) => Set<string>> {
  const reached = [...remote.refs, ...ownBranches].map((r) => r.sha);
  const present = await presentCommits(dir, [...tips, ...reached]);
  const revs = [
    ...tips.filter((sha) => present.has(sha)),
    ...reached.filter((sha) => present.has(sha)).map((sha) => `^${sha}`),
  ];
  const out = await git(
    dir,
    ["rev-list", "--parents", "--stdin"],
    `${revs.join("\n")}\n`,
  );
  const parents = new Map(
    out.split("\n").map((entry) => {
      const [sha = "", ...rest] = entry.split(" ");
      return [sha, rest] as const;
    }),
  );
  return (tip) => {
    const found = new Set(parents.has(tip) ? [tip] : []);
    // A Set's iteration also visits what is added while it runs.
    for (const sha of found) {
      for (const parent of parents.get(sha) ?? []) {
        if (parents.has(parent)) found.add(parent);
      }
    }
    return found;
  };
}

/**
 * The commits a push of `tip` would publish, for `scanOutgoing`. A merge shows
 * what it adds beyond the automatic merge of its parents.
 */
export async function outgoingCommits(
  dir: string,
  remote: RemoteFacts,
  tip: string,
): Promise<OutgoingCommit[]> {
  const live = await presentCommits(
    dir,
    remote.refs.map((r) => r.sha),
  );
  // Without it, all of history would read as outgoing.
  if (!live.has(remote.defaultSha)) {
    throw new Error("origin's default branch is not in this clone");
  }
  const revs = [tip, ...[...live].map((sha) => `^${sha}`)].join("\n");
  const log = (args: readonly string[]) =>
    git(
      dir,
      [
        "-c",
        "log.showRoot=true",
        "log",
        "--no-show-signature",
        "--no-notes",
        "--encoding=UTF-8",
        "--no-renames",
        "--no-color",
        "--ignore-submodules=none",
        "--diff-merges=remerge",
        ...args,
        "--stdin",
      ],
      `${revs}\n`,
    );

  const commits = new Map<string, OutgoingCommit>();
  const tokens = (
    await log(["-z", "--name-status", "--format=%x01%H %P%x00%B"])
  ).split("\0");
  let current: OutgoingCommit | undefined;
  for (let i = 0; i < tokens.length; i++) {
    const token = (tokens[i] ?? "").replace(/^\n+/, "");
    if (token.startsWith("\x01")) {
      const [sha = "", ...parents] = token.slice(1).trim().split(" ");
      // git shows no remerge diff for an octopus merge.
      if (parents.length > 2) {
        throw new Error(`commit ${sha.slice(0, 7)} merges too many parents`);
      }
      current = { sha, message: tokens[++i] ?? "", paths: [], added: [] };
      commits.set(sha, current);
    } else if (/^[AMTUD]$/.test(token)) {
      const path = tokens[++i] ?? "";
      if (token !== "D") current?.paths.push(path);
    }
  }

  // `--text`: a file marked binary must not hide its lines.
  const patch = await log([
    "-p",
    "-U0",
    "--text",
    "--no-textconv",
    "--no-ext-diff",
    "--submodule=short",
    "--format=%x01%H",
  ]);
  let added: string[] | undefined;
  let inHunk = false;
  for (const entry of patch.split("\n")) {
    if (entry.startsWith("\x01")) {
      added = commits.get(entry.slice(1))?.added;
      inHunk = false;
    } else if (entry.startsWith("diff --git ")) {
      inHunk = false;
    } else if (entry.startsWith("@@")) {
      inHunk = true;
    } else if (inHunk && entry.startsWith("+")) {
      added?.push(entry.slice(1));
    }
  }
  return [...commits.values()];
}

/**
 * The names that no file at `sha` holds as a whole word, whatever the case.
 * `sha` is the live default branch: a word published there reveals nothing
 * new. A name that cannot be looked up counts as unpublished.
 */
export async function unpublishedNames(
  dir: string,
  sha: string,
  names: readonly string[],
): Promise<string[]> {
  const unpublished: string[] = [];
  for (const name of names) {
    // `-w` also counts `_` as part of a word, which only keeps more. A regular
    // expression instead of `-F` is some twenty times slower on a whole tree.
    // git grep exits 1 when nothing matches, so a failure also lands here.
    await git(dir, [
      "grep",
      "-q",
      "-I",
      "-i",
      "-w",
      "-F",
      "-e",
      name,
      sha,
    ]).catch(() => unpublished.push(name));
  }
  return unpublished;
}

const repoName = (commonDir: string) =>
  basename(commonDir) === ".git"
    ? basename(dirname(commonDir))
    : basename(commonDir).replace(/\.git$/, "");

/** The folder names of the known repos other than `scanned`; all are common dirs. */
export function otherRepoNames(
  scanned: string,
  known: readonly string[],
  url: string | null,
): string[] {
  const remoteName = url
    ?.replace(/\/+$/, "")
    .split(/[/:]/)
    .at(-1)
    ?.replace(/\.git$/, "");
  // Another clone of the scanned repo is not another repo.
  const own = new Set(
    [repoName(scanned), remoteName ?? ""].map((n) => n.toLowerCase()),
  );
  return [...new Set(known.map(repoName))].filter(
    (name) => !own.has(name.toLowerCase()),
  );
}
