// What the worktree and branch sweep reads from `origin`: its refs with git, its
// pull requests and visibility with gh. A gh failure reads as unknown, never as
// empty.
import type {
  Branch,
  Pr,
  RemoteFacts,
} from "../../../core/worktree/domain/model/repo-facts.ts";
import { type Gh, git, line, message, redact } from "./sweep-exec.ts";
import { HEADS, presentCommits } from "./sweep-local-facts.ts";

const PR_LIMIT = 5000;
const FETCH_BATCH = 500;
const PULL_HEAD = /^refs\/pull\/(\d+)\/head$/;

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
