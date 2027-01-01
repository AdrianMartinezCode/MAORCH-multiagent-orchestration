// What the worktree and branch sweep reads (docs/plan/worktree-sweep/spec.md):
// git and gh, async, one process at a time. Nothing here pushes, deletes or
// moves a ref. Every failure rejects or reads as unknown, never as empty.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
  type FileState,
  landedCommit,
  landedPr,
  type OutgoingCommit,
  type PrRef,
  type TipFacts,
} from "../../../core/domain/worktree-sweep.ts";

/** Runs `gh` with `args` in `cwd` and resolves its stdout; rejects on failure. */
export type Gh = (args: readonly string[], cwd: string) => Promise<string>;

export type Branch = { name: string; sha: string };

export type LocalRepo = {
  /** The repo's git common dir, absolute. */
  commonDir: string;
  /** As `git worktree list` has them, the main one first. */
  worktrees: {
    path: string;
    head: string | null;
    /** Short name; null when detached. */
    branch: string | null;
    locked: boolean;
  }[];
  /** Every local branch. */
  branches: Branch[];
};

export type WorktreeState = {
  head: string | null;
  branch: string | null;
  /** Tracked files with uncommitted changes. */
  changed: string[];
  /** Every untracked file. */
  untracked: string[];
  /** Ignored files; a wholly ignored folder is one entry ending in `/`. */
  ignored: string[];
  /** What only this worktree holds and would go with it, as reasons to keep. */
  own: string[];
};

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

export type Pr = {
  number: number;
  state: "open" | "closed" | "merged";
  head: string;
  headBranch: string;
  base: string;
  merge: string | null;
  mergedAt: number | null;
};

export type RemoteFacts = {
  /** `origin`'s URL, without credentials. */
  url: string;
  defaultBranch: string;
  defaultSha: string;
  /** Live refs from `ls-remote`, full names: branches, tags, `refs/pull/N/head`. */
  refs: Branch[];
  /** `complete` is false when the list was cut at the limit. */
  prs: { list: Pr[]; complete: boolean } | { unknown: string };
  /** True only when GitHub says so. */
  isPrivate: boolean;
};

export type TipRead = TipFacts | { unknown: string };

const TIMEOUT_MS = 60_000;
const MAX_OUTPUT = 256 * 1024 * 1024;
const PR_LIMIT = 5000;
const FETCH_BATCH = 500;
const HEADS = "refs/heads/";
const PULL_HEAD = /^refs\/pull\/(\d+)\/head$/;

/** Drops `user:password@` from every URL in a text. */
const redact = (text: string) => text.replace(/\/\/[^\s/'"]*@/g, "//");

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** The server's environment, with no prompt and no inherited repository. */
export function environment(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const name of ["DIR", "WORK_TREE", "COMMON_DIR", "INDEX_FILE"]) {
    delete env[`GIT_${name}`];
  }
  return {
    ...env,
    LC_ALL: "C",
    GIT_TERMINAL_PROMPT: "0",
    GIT_ASKPASS: "",
    SSH_ASKPASS_REQUIRE: "never",
    GCM_INTERACTIVE: "never",
    GIT_SSH_COMMAND: `${env.GIT_SSH_COMMAND ?? "ssh"} -o BatchMode=yes`,
    GIT_OPTIONAL_LOCKS: "0",
    GIT_NO_REPLACE_OBJECTS: "1",
    // A partial clone must not go to the network for one object.
    GIT_NO_LAZY_FETCH: "1",
    GH_PROMPT_DISABLED: "1",
    GH_NO_UPDATE_NOTIFIER: "1",
  };
}

/** A process killed before it ended: its work may be half done. */
export class CutShort extends Error {}

function exec(
  command: string,
  args: readonly string[],
  cwd: string,
  input = "",
  timeout = TIMEOUT_MS,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      command,
      [...args],
      {
        cwd,
        env: environment(),
        encoding: "utf8",
        timeout,
        killSignal: "SIGKILL",
        maxBuffer: MAX_OUTPUT,
      },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout);
        const why = error.killed
          ? `timed out after ${timeout / 1000} s`
          : stderr.trim().slice(0, 500) || error.message;
        const Failure = error.killed || error.signal ? CutShort : Error;
        reject(new Failure(redact(`${basename(command)} failed: ${why}`)));
      },
    );
    // A process that exits without reading must not crash the server.
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
  });
}

/** One git process with the sweep's environment and timeout; resolves stdout. */
export const git = (
  cwd: string,
  args: readonly string[],
  input?: string,
  timeoutMs?: number,
) => exec("git", args, cwd, input, timeoutMs);

const line = async (cwd: string, args: readonly string[]) =>
  (await git(cwd, args)).replace(/\n$/, "");

/** The real `gh`: 60 s timeout, no prompts. */
export function ghCli(command = "gh"): Gh {
  return (args, cwd) => exec(command, args, cwd);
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

function toPr(raw: Record<string, unknown>): Pr {
  const { number, headRefOid, headRefName, baseRefName } = raw;
  const state = String(raw.state).toLowerCase();
  if (
    typeof number !== "number" ||
    typeof headRefOid !== "string" ||
    typeof headRefName !== "string" ||
    typeof baseRefName !== "string" ||
    (state !== "open" && state !== "closed" && state !== "merged")
  ) {
    throw new Error("gh pr list returned an unexpected shape");
  }
  const merge = (raw.mergeCommit as { oid?: unknown } | null)?.oid;
  const mergedAt = Date.parse(String(raw.mergedAt));
  return {
    number,
    state,
    head: headRefOid,
    headBranch: headRefName,
    base: baseRefName,
    merge: typeof merge === "string" ? merge : null,
    mergedAt: Number.isNaN(mergedAt) ? null : mergedAt,
  };
}

async function listPrs(
  gh: Gh,
  url: string,
  cwd: string,
): Promise<RemoteFacts["prs"]> {
  try {
    const out = await gh(
      [
        "pr",
        "list",
        "--repo",
        url,
        "--state",
        "all",
        "--limit",
        String(PR_LIMIT),
        "--json",
        "number,state,headRefOid,headRefName,baseRefName,mergeCommit,mergedAt",
      ],
      cwd,
    );
    const list = (JSON.parse(out) as Record<string, unknown>[]).map(toPr);
    return { list, complete: list.length < PR_LIMIT };
  } catch (error) {
    return { unknown: redact(message(error)) };
  }
}

async function privateRepo(gh: Gh, url: string, cwd: string): Promise<boolean> {
  try {
    const out = await gh(["repo", "view", url, "--json", "isPrivate"], cwd);
    return (JSON.parse(out) as { isPrivate?: unknown }).isPrivate === true;
  } catch {
    // Unknown counts as public: the push scan then also looks for names.
    return false;
  }
}

/**
 * What `origin` has now; rejects with no remote, a shallow clone or any git
 * error. `fetch` brings the objects of branches and PR heads this clone misses,
 * without moving a ref. A gh failure only makes `prs` unknown.
 */
export async function readRemote(
  dir: string,
  { gh, fetch }: { gh: Gh; fetch: boolean },
): Promise<RemoteFacts> {
  const url = redact(await line(dir, ["remote", "get-url", "origin"]));
  if ((await line(dir, ["rev-parse", "--is-shallow-repository"])) !== "false") {
    throw new Error("the clone is shallow");
  }
  let defaultBranch = "";
  const refs: Branch[] = [];
  const listed = await git(dir, ["ls-remote", "--symref", "origin"]);
  for (const entry of listed.split("\n")) {
    const [sha = "", name = ""] = entry.split("\t");
    if (name === "HEAD") {
      if (sha.startsWith(`ref: ${HEADS}`)) {
        defaultBranch = sha.slice(`ref: ${HEADS}`.length);
      }
    } else if (
      name.startsWith(HEADS) ||
      name.startsWith("refs/tags/") ||
      // Not `refs/pull/N/merge`, a merge GitHub makes up.
      PULL_HEAD.test(name)
    ) {
      refs.push({ name, sha });
    }
  }
  const defaultSha = refs.find((r) => r.name === HEADS + defaultBranch)?.sha;
  if (!defaultSha) throw new Error("origin has no default branch");
  const prs = await listPrs(gh, url, dir);
  const isPrivate = await privateRepo(gh, url, dir);
  if (fetch) {
    const numbers = new Set(
      "list" in prs ? prs.list.map((pr) => pr.number) : [],
    );
    const wanted = refs.filter(
      (r) =>
        r.name.startsWith(HEADS) ||
        numbers.has(Number(PULL_HEAD.exec(r.name)?.[1])),
    );
    const present = await presentCommits(
      dir,
      wanted.map((r) => r.sha),
    );
    const missing = wanted
      .filter((r) => !present.has(r.sha))
      .map((r) => r.name);
    for (let i = 0; i < missing.length; i += FETCH_BATCH) {
      await git(dir, [
        "fetch",
        "--no-auto-maintenance",
        "--no-tags",
        "--no-prune",
        "--no-recurse-submodules",
        "--no-write-fetch-head",
        // An empty refmap: no remote-tracking ref moves.
        "--refmap=",
        "origin",
        ...missing.slice(i, i + FETCH_BATCH),
      ]);
    }
  }
  return { url, defaultBranch, defaultSha, refs, prs, isPrivate };
}

/** The `--raw -z` output of a diff or a log in `%x01%H` format. */
function rawCommits(out: string) {
  const commits = [{ sha: "", files: new Map<string, FileState>() }];
  const tokens = out.split("\0");
  for (let i = 0; i < tokens.length; i++) {
    let token = (tokens[i] ?? "").replace(/^\n+/, "");
    if (token.startsWith("\x01")) {
      const [sha = "", rest = ""] = token.slice(1).split(/\n+/);
      commits.push({ sha, files: new Map() });
      token = rest;
    }
    if (!token.startsWith(":")) continue;
    const [, mode = "", , blob = ""] = token.split(" ");
    commits
      .at(-1)
      ?.files.set(tokens[++i] ?? "", mode === "000000" ? null : { mode, blob });
  }
  return commits;
}

const RAW = [
  "-r",
  "-z",
  "--raw",
  "--no-renames",
  "--no-abbrev",
  "--ignore-submodules=none",
];

/** The tip's net change against the merge base, and whether the default has it. */
async function changes(
  dir: string,
  defaultSha: string,
  tip: string,
): Promise<{ noChange: boolean; landed: () => Promise<boolean> }> {
  const base = await line(dir, ["merge-base", defaultSha, tip]);
  const diff = await git(dir, ["diff-tree", ...RAW, base, tip]);
  const changed = rawCommits(diff)[0]?.files ?? new Map();
  return {
    noChange: changed.size === 0,
    landed: async () => {
      if (changed.size === 0) return false;
      // Only commits that touch a changed file can change the answer.
      const log = await git(dir, [
        "--literal-pathspecs",
        "log",
        "--no-show-signature",
        "--first-parent",
        "--diff-merges=first-parent",
        "--reverse",
        ...RAW,
        "--format=%x01%H",
        `${base}..${defaultSha}`,
        "--",
        ...changed.keys(),
      ]);
      return landedCommit(changed, rawCommits(log).slice(1)) !== null;
    },
  };
}

/**
 * The commits of `sources` that the default branch lacks, and which of `tips`
 * each one holds, from one `git log`.
 */
async function readGraph(
  dir: string,
  defaultSha: string,
  sources: readonly string[],
  tips: readonly string[],
) {
  const out = sources.length
    ? await git(
        dir,
        [
          "log",
          "--no-show-signature",
          "--topo-order",
          "--format=%H %ct %P",
          "--stdin",
        ],
        `${sources.join("\n")}\n^${defaultSha}\n`,
      )
    : "";
  const bit = new Map(tips.map((tip, i) => [tip, 1n << BigInt(i)]));
  const below = new Map<string, bigint>();
  const committedAt = new Map<string, number>();
  // Parents come last in topological order, so go backwards.
  for (const entry of out.split("\n").reverse()) {
    if (entry === "") continue;
    const [sha = "", time, ...parents] = entry.split(" ");
    let held = bit.get(sha) ?? 0n;
    for (const parent of parents) held |= below.get(parent) ?? 0n;
    below.set(sha, held);
    committedAt.set(sha, Number(time) * 1000);
  }
  return {
    committedAt,
    outside: (sha: string) => below.has(sha),
    holds: (holder: string, tip: string) =>
      holder === tip || ((below.get(holder) ?? 0n) & (bit.get(tip) ?? 0n)) > 0n,
  };
}

const PR_ORDER = ["open", "merged", "closed"];

/**
 * The facts of each tip, by sha. `ownBranches` are the local branches whose
 * holding a tip keeps it (`TipFacts.localBranches`).
 */
export async function readTips(
  dir: string,
  remote: RemoteFacts,
  tips: readonly string[],
  ownBranches: readonly Branch[],
): Promise<Map<string, TipRead>> {
  const unique = [...new Set(tips)];
  const read = new Map<string, TipRead>();
  const allUnknown = (why: string) =>
    new Map(unique.map((tip) => [tip, { unknown: why }]));
  const prs = "list" in remote.prs ? remote.prs : null;
  const list = prs?.list ?? [];
  const { defaultSha, defaultBranch } = remote;
  let present: Set<string>;
  let graph: Awaited<ReturnType<typeof readGraph>>;
  try {
    present = await presentCommits(dir, [
      defaultSha,
      ...unique,
      ...ownBranches.map((b) => b.sha),
      ...remote.refs.map((r) => r.sha),
      ...list.flatMap((pr) => [pr.head, ...(pr.merge ? [pr.merge] : [])]),
    ]);
    if (!present.has(defaultSha)) {
      return allUnknown("origin's default branch is not in this clone");
    }
    const sources = [...present].filter((sha) => sha !== defaultSha);
    graph = await readGraph(
      dir,
      defaultSha,
      sources,
      unique.filter((tip) => present.has(tip)),
    );
  } catch (error) {
    return allUnknown(message(error));
  }
  const { holds, outside } = graph;
  const onDefault = (sha: string) => present.has(sha) && !outside(sha);
  const allHeadsRead = list.every((pr) => present.has(pr.head));
  const heads = remote.refs.filter((r) => r.name.startsWith(HEADS));
  const held = (tip: string) =>
    unique.filter((t) => t !== tip && holds(t, tip));
  const inner = new Set(unique.filter((tip) => held(tip).length > 0));

  const prOf = (tip: string): TipFacts["pr"] => {
    const found = list
      .filter((pr) => holds(pr.head, tip))
      .sort((a, b) => PR_ORDER.indexOf(a.state) - PR_ORDER.indexOf(b.state));
    const first: PrRef | undefined = found[0];
    if (first) return { number: first.number, state: first.state };
    // "No PR" is only known when every PR and its head were read.
    return prs?.complete && allHeadsRead ? null : "unknown";
  };

  for (const tip of unique) {
    if (!present.has(tip)) {
      read.set(tip, { unknown: "the commit is not in this clone" });
      continue;
    }
    const merged = onDefault(tip);
    const exact = heads.find((r) => r.sha === tip);
    const branch = exact ?? heads.find((r) => holds(r.sha, tip));
    const facts: TipFacts = {
      onDefault: merged,
      landed: false,
      pr: prOf(tip),
      onRemote: merged || remote.refs.some((r) => holds(r.sha, tip)),
      remoteBranch: branch
        ? { name: branch.name.slice(HEADS.length), exact: branch === exact }
        : null,
      noChange: false,
      // The outermost holder: one that no other tip holds.
      outerTip: held(tip).find((outer) => !inner.has(outer)) ?? null,
      localBranches: ownBranches
        .filter((b) => holds(b.sha, tip))
        .map((b) => b.name),
    };
    try {
      if (!merged) {
        const change = await changes(dir, defaultSha, tip);
        const byPr = landedPr(
          graph.committedAt.get(tip) ?? Number.POSITIVE_INFINITY,
          list.flatMap((pr) =>
            pr.state === "merged" && pr.merge && pr.mergedAt !== null
              ? {
                  number: pr.number,
                  base: pr.base,
                  containsTip: holds(pr.head, tip),
                  mergeOnDefault: onDefault(pr.merge),
                  mergedAt: pr.mergedAt,
                }
              : [],
          ),
          defaultBranch,
        );
        facts.noChange = change.noChange;
        facts.landed = byPr !== null || (await change.landed());
      }
      read.set(tip, facts);
    } catch (error) {
      read.set(tip, { unknown: message(error) });
    }
  }
  return read;
}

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
