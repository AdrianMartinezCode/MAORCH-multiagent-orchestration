// What the worktree and branch sweep reads about each commit it might remove or
// push: what holds it, its pull request and whether its change has landed.
import type {
  Branch,
  RemoteFacts,
  TipRead,
} from "../../../core/worktree/domain/model/repo-facts.ts";
import {
  type FileState,
  landedCommit,
  landedPr,
  type PrRef,
  type TipFacts,
  withChange,
} from "../../../core/worktree/domain/model/tip-outcome.ts";
import { git, line, message } from "./sweep-exec.ts";
import { HEADS, presentCommits } from "./sweep-local-facts.ts";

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
    let facts: TipFacts = {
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
        facts = withChange(facts, {
          noChange: change.noChange,
          landed: byPr !== null || (await change.landed()),
        });
      }
      read.set(tip, facts);
    } catch (error) {
      read.set(tip, { unknown: message(error) });
    }
  }
  return read;
}
