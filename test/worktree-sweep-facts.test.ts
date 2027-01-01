import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type Gh,
  ghCli,
  otherRepoNames,
  outgoingCommits,
  readRemote,
  readRepo,
  readTips,
  readWorktree,
  repoOf,
} from "../src/adapters/out/git/sweep-facts.ts";
import { scanOutgoing } from "../src/core/worktree/domain/model/push-scan.ts";
import type { Branch } from "../src/core/worktree/domain/model/repo-facts.ts";
import { tipOutcome } from "../src/core/worktree/domain/model/tip-outcome.ts";

// What the worktree and branch sweep reads (docs/plan/worktree-sweep/spec.md).

let root: string;
let origin: string;
let work: string;
let base: string;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, stdio: "pipe", encoding: "utf8" }).trim();

function identify(cwd: string) {
  git(cwd, "config", "user.name", "t");
  git(cwd, "config", "user.email", "t@t");
  git(cwd, "config", "commit.gpgsign", "false");
}

/** Writes (null deletes) the files, commits everything and returns the sha. */
function commit(
  files: Record<string, string | null>,
  message = "work",
  cwd = work,
): string {
  for (const [path, text] of Object.entries(files)) {
    if (text === null) rmSync(join(cwd, path));
    else {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      writeFileSync(join(cwd, path), text);
    }
  }
  git(cwd, "add", "-A");
  git(cwd, "commit", "-qm", message, "--allow-empty");
  return git(cwd, "rev-parse", "HEAD");
}

const branchOff = (name: string, from = "main") =>
  git(work, "checkout", "-q", "-b", name, from);
const toMain = () => git(work, "checkout", "-q", "main");
const push = (ref: string, to = ref) =>
  git(work, "push", "-q", "origin", `${ref}:${to}`);
const deleteOnRemote = (ref: string) => git(origin, "update-ref", "-d", ref);

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-facts-")));
  origin = join(root, "origin.git");
  work = join(root, "work");
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "clone", "-q", origin, work);
  identify(work);
  git(work, "checkout", "-q", "-b", "main");
  base = commit({ "a.txt": "hello\n" }, "init");
  push("main");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function pr(number: number, state: string, head: string, extra = {}) {
  return {
    number,
    state,
    headRefOid: head,
    headRefName: `pr-${number}`,
    baseRefName: "main",
    mergeCommit: null,
    mergedAt: null,
    ...extra,
  };
}

function fakeGh(prs: object[] | Error = []) {
  const calls: (readonly string[])[] = [];
  const gh: Gh = async (args) => {
    calls.push(args);
    if (prs instanceof Error) throw prs;
    if (args[0] === "pr") return JSON.stringify(prs);
    return JSON.stringify({ isPrivate: true });
  };
  return { gh, calls };
}

const remoteOf = (prs: object[] | Error = [], fetch = true) =>
  readRemote(work, { gh: fakeGh(prs).gh, fetch });

async function factsOf(
  tip: string,
  prs: object[] | Error = [],
  { fetch = true, own = [] as Branch[] } = {},
) {
  const remote = await remoteOf(prs, fetch);
  const read = (await readTips(work, remote, [tip], own)).get(tip);
  if (!read || "unknown" in read) throw new Error(`no facts: ${inspect(read)}`);
  return read;
}

/** The error of a rejection that is not the stub's. */
async function failure(promise: Promise<unknown>): Promise<Error> {
  const error = await promise.then(
    () => new Error("resolved"),
    (e: Error) => e,
  );
  expect(error.message).not.toMatch(/not implemented|^resolved$/);
  return error;
}

describe("readRemote", () => {
  it("reads the live default branch, refs, pull requests and visibility", async () => {
    push("main", "refs/pull/1/head");
    const other = join(root, "other");
    git(root, "clone", "-q", origin, other);
    identify(other);
    const live = commit({ "n.txt": "n\n" }, "new", other);
    git(other, "push", "-q", "origin", "main");
    const mergedAt = "2026-01-02T03:04:05Z";
    const remote = await remoteOf([
      pr(1, "MERGED", base, { mergeCommit: { oid: live }, mergedAt }),
      pr(2, "OPEN", base),
    ]);
    expect(remote).toMatchObject({
      url: origin,
      defaultBranch: "main",
      defaultSha: live,
      isPrivate: true,
    });
    expect(remote.refs).toContainEqual({
      name: expect.stringMatching(/main$/),
      sha: live,
    });
    expect(remote.refs).toContainEqual({ name: "refs/pull/1/head", sha: base });
    const common = { head: base, base: "main" };
    expect(remote.prs).toEqual({
      complete: true,
      list: [
        {
          ...common,
          number: 1,
          state: "merged",
          headBranch: "pr-1",
          merge: live,
          mergedAt: Date.parse(mergedAt),
        },
        {
          ...common,
          number: 2,
          state: "open",
          headBranch: "pr-2",
          merge: null,
          mergedAt: null,
        },
      ],
    });
  });

  it("is not private and has unknown pull requests when gh fails", async () => {
    const remote = await remoteOf(new Error("gh down"));
    expect(remote.isPrivate).toBe(false);
    expect(remote.prs).toHaveProperty("unknown");
  });

  it("changes no ref and no object without fetch", async () => {
    const other = join(root, "other");
    git(root, "clone", "-q", origin, other);
    identify(other);
    commit({ "n.txt": "n\n" }, "new", other);
    git(other, "push", "-q", "origin", "main", "main:refs/pull/3/head");
    const snapshot = () => [
      git(work, "for-each-ref"),
      git(work, "cat-file", "--batch-check", "--batch-all-objects"),
    ];
    const before = snapshot();
    await remoteOf([], false);
    expect(snapshot()).toEqual(before);
  });

  it("rejects with no origin remote", async () => {
    git(work, "remote", "remove", "origin");
    await failure(remoteOf());
  });

  it("rejects a shallow clone", async () => {
    commit({ "b.txt": "b\n" });
    push("main");
    const shallow = join(root, "shallow");
    git(root, "clone", "-q", "--depth", "1", `file://${origin}`, shallow);
    await failure(readRemote(shallow, { gh: fakeGh().gh, fetch: true }));
  });

  it("rejects when origin cannot be read", async () => {
    git(work, "remote", "set-url", "origin", join(root, "missing.git"));
    await failure(remoteOf());
  });

  it("never puts the URL's password in the error", async () => {
    const url = "http://user:s3cretpw@127.0.0.1:1/x.git";
    git(work, "remote", "set-url", "origin", url);
    expect(inspect(await failure(remoteOf()))).not.toContain("s3cretpw");
  });
});

describe("readTips", () => {
  it("does not count a branch deleted on the remote but still tracked here", async () => {
    branchOff("feature");
    const tip = commit({ "f.txt": "f\n" });
    push("feature");
    deleteOnRemote("refs/heads/feature");
    expect(git(work, "rev-parse", "origin/feature")).toBe(tip);
    expect(await factsOf(tip)).toMatchObject({
      onRemote: false,
      remoteBranch: null,
      pr: null,
    });
  });

  it("marks a live remote branch exact only when the tip is its head", async () => {
    branchOff("feature");
    const inner = commit({ "f.txt": "1\n" });
    const head = commit({ "f.txt": "2\n" });
    push("feature");
    expect((await factsOf(head)).remoteBranch).toEqual({
      name: "feature",
      exact: true,
    });
    expect((await factsOf(inner)).remoteBranch).toEqual({
      name: "feature",
      exact: false,
    });
  });

  it("removes a closed PR's tip that its pull ref keeps on the remote", async () => {
    branchOff("feature");
    const tip = commit({ "f.txt": "f\n" });
    push("feature", "refs/pull/7/head");
    const facts = await factsOf(tip, [pr(7, "CLOSED", tip)]);
    expect(facts).toMatchObject({
      onRemote: true,
      pr: { number: 7, state: "closed" },
    });
    expect(tipOutcome(facts).action).toBe("remove");
  });

  it("fetches a PR head ahead of the tip that this clone does not have", async () => {
    branchOff("feature");
    const tip = commit({ "f.txt": "f\n" });
    push("feature");
    const other = join(root, "other");
    git(root, "clone", "-q", "-b", "feature", origin, other);
    identify(other);
    const ahead = commit({ "g.txt": "g\n" }, "more", other);
    git(other, "push", "-q", "origin", "HEAD:refs/pull/7/head");
    deleteOnRemote("refs/heads/feature");
    const facts = await factsOf(tip, [pr(7, "CLOSED", ahead)]);
    expect(facts).toMatchObject({
      onRemote: true,
      pr: { number: 7, state: "closed" },
    });
    expect(tipOutcome(facts).action).toBe("remove");
  });

  it("keeps a closed PR's tip that is no longer on the remote", async () => {
    branchOff("feature");
    const tip = commit({ "f.txt": "f\n" });
    const facts = await factsOf(tip, [pr(7, "CLOSED", tip)]);
    expect(facts.onRemote).toBe(false);
    expect(tipOutcome(facts).action).toBe("keep");
  });

  it("has an unknown PR when a PR head is not here and fetch is off", async () => {
    branchOff("feature");
    const tip = commit({ "f.txt": "f\n" });
    const facts = await factsOf(tip, [pr(7, "CLOSED", "1".repeat(40))], {
      fetch: false,
    });
    expect(facts.pr).toBe("unknown");
  });

  it("still sees a merged tip on the default branch when gh fails", async () => {
    const facts = await factsOf(base, new Error("gh down"));
    expect(facts.onDefault).toBe(true);
    expect(tipOutcome(facts).action).toBe("remove");
  });

  it("keeps an unpushed tip with an unknown PR when gh fails", async () => {
    branchOff("feature");
    const tip = commit({ "f.txt": "f\n" });
    const facts = await factsOf(tip, new Error("gh down"));
    expect(facts).toMatchObject({ onDefault: false, pr: "unknown" });
    expect(tipOutcome(facts).action).toBe("keep");
  });

  it("is landed after a squash merge, also when main edits the file later", async () => {
    branchOff("feature");
    commit({ "f.txt": "1\n" });
    const tip = commit({ "f.txt": "2\n", "g.txt": "g\n" });
    toMain();
    commit({ "f.txt": "2\n", "g.txt": "g\n" }, "squash");
    push("main");
    const facts = await factsOf(tip);
    expect(facts).toMatchObject({ onDefault: false, landed: true });
    expect(tipOutcome(facts).action).toBe("remove");
    commit({ "f.txt": "3\n" }, "later");
    push("main");
    expect((await factsOf(tip)).landed).toBe(true);
  });

  it.each([
    ["one file is missing", { "f.txt": "x y\n" }],
    ["only whitespace differs", { "f.txt": "x  y\n", "g.txt": "g\n" }],
  ])("is not landed when %s", async (_name, onMain) => {
    branchOff("feature");
    const tip = commit({ "f.txt": "x y\n", "g.txt": "g\n" });
    toMain();
    commit(onMain, "partial");
    push("main");
    expect((await factsOf(tip)).landed).toBe(false);
  });

  it.each([
    ["rename", { "a.txt": null, "c.txt": "hello\n" }],
    ["deleted file", { "a.txt": null }],
  ])("is landed when main has the same %s", async (_name, change) => {
    branchOff("feature");
    const tip = commit(change);
    toMain();
    commit({ "other.txt": "o\n" }, "unrelated");
    push("main");
    expect((await factsOf(tip)).landed).toBe(false);
    commit(change, "same change");
    push("main");
    expect((await factsOf(tip)).landed).toBe(true);
  });

  it("is landed when a side branch brought the squash into main", async () => {
    branchOff("feature");
    const tip = commit({ "f.txt": "f\n" });
    branchOff("side", "main");
    commit({ "f.txt": "f\n" }, "squash");
    toMain();
    commit({ "other.txt": "o\n" }, "unrelated");
    git(work, "merge", "-q", "--no-ff", "-m", "merge side", "side");
    push("main");
    expect((await factsOf(tip)).landed).toBe(true);
  });

  it("has no change when the net change against the merge base is empty", async () => {
    branchOff("feature");
    commit({ "f.txt": "f\n" });
    const tip = commit({ "f.txt": null }, "undo");
    expect((await factsOf(tip)).noChange).toBe(true);
  });

  it("is landed by a PR merged into main after the commit", async () => {
    branchOff("feature");
    const tip = commit({ "f.txt": "f\n" });
    toMain();
    const oid = commit({ "f.txt": "edited in the merge\n" }, "squash");
    push("main");
    const merged = pr(4, "MERGED", tip, {
      mergeCommit: { oid },
      mergedAt: new Date(Date.now() + 60_000).toISOString(),
    });
    expect((await factsOf(tip, [merged])).landed).toBe(true);
  });

  it("names the outermost tip that holds each inner one", async () => {
    branchOff("feature");
    const tips = ["1", "2", "3"].map((n) => commit({ "f.txt": `${n}\n` }));
    const [first, second, third] = tips as [string, string, string];
    const read = await readTips(work, await remoteOf(), tips, []);
    expect(read.get(first)).toMatchObject({ outerTip: third });
    expect(read.get(second)).toMatchObject({ outerTip: third });
    expect(read.get(third)).toMatchObject({ outerTip: null });
  });

  it("names the own local branches that hold the tip", async () => {
    branchOff("feature");
    const tip = commit({ "f.txt": "1\n" });
    const head = commit({ "f.txt": "2\n" });
    const own = [
      { name: "mine", sha: head },
      { name: "elsewhere", sha: base },
    ];
    expect((await factsOf(tip, [], { own })).localBranches).toEqual(["mine"]);
  });

  it("gives unknown, not facts, for a commit that does not exist", async () => {
    const sha = "0123456789".repeat(4);
    const read = await readTips(work, await remoteOf(), [sha], []);
    expect(read.get(sha)).toEqual({ unknown: expect.any(String) });
  });
});

describe("local reads", () => {
  it("reads the common dir, worktrees and branches of a repo", async () => {
    const named = join(root, "named");
    const detached = join(root, "detached");
    git(work, "worktree", "add", "-q", "-b", "feature", named);
    git(work, "worktree", "add", "-q", "--detach", detached);
    git(work, "worktree", "lock", detached);
    const repo = await readRepo(work);
    expect(repo.commonDir).toBe(join(work, ".git"));
    expect(repo.worktrees[0]).toMatchObject({ path: work, branch: "main" });
    expect(repo.worktrees).toContainEqual({
      path: named,
      head: base,
      branch: "feature",
      locked: false,
    });
    expect(repo.worktrees).toContainEqual({
      path: detached,
      head: base,
      branch: null,
      locked: true,
    });
    expect(repo.branches).toEqual([
      { name: "feature", sha: base },
      { name: "main", sha: base },
    ]);
  });

  it("reads changed, untracked and ignored files of a worktree", async () => {
    const head = commit({ ".gitignore": "node_modules/\n.env\n" });
    writeFileSync(join(work, "a.txt"), "changed\n");
    for (const path of ["runs/x/y", "node_modules/m/i.js", ".env"]) {
      mkdirSync(dirname(join(work, path)), { recursive: true });
      writeFileSync(join(work, path), "z\n");
    }
    const state = await readWorktree(work);
    expect(state).toMatchObject({
      head,
      branch: "main",
      changed: ["a.txt"],
      untracked: ["runs/x/y"],
    });
    expect([...state.ignored].sort()).toEqual([".env", "node_modules/"]);
  });

  it("rejects a plain folder inside another repo", async () => {
    mkdirSync(join(work, "plain"));
    await failure(readWorktree(join(work, "plain")));
  });

  it("gives the main repo's git dir for a worktree", async () => {
    git(work, "worktree", "add", "-q", "--detach", join(root, "wt"));
    expect(await repoOf(join(root, "wt"))).toBe(join(work, ".git"));
  });

  it("names the other repos once, without the scanned one", () => {
    const known = [
      "/x/app/.git",
      "/y/app/.git",
      "/z/tool/.git",
      "/a/secret/.git",
      "/b/secret/.git",
      "/c/x.git",
    ];
    const url = "https://github.com/o/tool.git";
    const names = otherRepoNames("/x/app/.git", known, url);
    expect([...names].sort()).toEqual(["secret", "x"]);
  });
});

describe("outgoingCommits", () => {
  const outgoing = async (tip: string) =>
    outgoingCommits(work, await remoteOf(), tip);

  it("lists only commits on no live remote ref, with what each adds", async () => {
    branchOff("shared");
    commit({ "s.txt": "s\n", "old.txt": "old\n" }, "pushed");
    push("shared");
    branchOff("feature", "shared");
    const first = commit({ "g.txt": "g\n" }, "was pushed once");
    push("feature", "gone");
    deleteOnRemote("refs/heads/gone");
    const tip = commit(
      { "f.txt": "plain\n++ plus line\n", "old.txt": null },
      "the message",
    );
    const commits = await outgoing(tip);
    expect(commits.map((c) => c.sha).sort()).toEqual([first, tip].sort());
    const last = commits.find((c) => c.sha === tip);
    expect(last?.message).toContain("the message");
    expect(last?.paths).toEqual(["f.txt"]);
    expect(last?.added).toEqual(["plain", "++ plus line"]);
  });

  it("rejects when the default branch is not in this clone", async () => {
    const tip = git(work, "rev-parse", "HEAD");
    const remote = await remoteOf();
    const missing = { ...remote, defaultSha: "1".repeat(40), refs: [] };
    await failure(outgoingCommits(work, missing, tip));
  });

  it("still holds a key added in one commit and removed in a later one", async () => {
    branchOff("feature");
    commit({ "k.txt": `AKIA${"ABCDEFGHIJKLMNOP"}\n` });
    const tip = commit({ "k.txt": null }, "remove it");
    const found = scanOutgoing(await outgoing(tip), {
      isPrivate: true,
      otherRepos: [],
    });
    expect(found).not.toBeNull();
  });

  it("includes the lines of a merge's conflict resolution", async () => {
    branchOff("feature");
    commit({ "a.txt": "branch side\n" });
    toMain();
    commit({ "a.txt": "main side\n" });
    push("main");
    git(work, "checkout", "-q", "feature");
    expect(() => git(work, "merge", "-q", "main")).toThrow();
    const tip = commit({ "a.txt": "resolved line\n" }, "merge");
    const commits = await outgoing(tip);
    expect(commits.find((c) => c.sha === tip)?.added).toContain(
      "resolved line",
    );
  });

  it("gives the added lines of a file marked -diff", async () => {
    branchOff("feature");
    const tip = commit({
      ".gitattributes": "h.txt -diff\n",
      "h.txt": "hidden line\n",
    });
    expect((await outgoing(tip))[0]?.added).toContain("hidden line");
  });
});

describe("ghCli", () => {
  const fakeCommand = () => {
    const path = join(root, "gh");
    writeFileSync(
      path,
      '#!/bin/sh\n[ "$1" = fail ] && exit 1\nprintf "%s %s" "$GH_PROMPT_DISABLED" "$*"\n',
    );
    chmodSync(path, 0o755);
    return path;
  };

  it("resolves stdout and disables prompts", async () => {
    const out = await ghCli(fakeCommand())(["pr", "list"], root);
    expect(out).toBe("1 pr list");
  });

  it("rejects when the command fails", async () => {
    await failure(ghCli(fakeCommand())(["fail"], root));
  });
});
