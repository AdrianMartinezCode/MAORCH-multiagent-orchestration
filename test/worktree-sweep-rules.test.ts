import { describe, expect, it } from "vitest";
import {
  parseAgentBranch,
  parseWorktreeFolder,
  pushBranch,
  threadOfPart,
} from "../src/core/worktree/domain/model/instance-name.ts";
import {
  type OutgoingCommit,
  prText,
  scanOutgoing,
  scanPublished,
} from "../src/core/worktree/domain/model/push-scan.ts";
import {
  type FileState,
  landedCommit,
  landedPr,
  type MergedPr,
  type Outcome,
  removable,
  type TipFacts,
  tipOutcome,
} from "../src/core/worktree/domain/model/tip-outcome.ts";

// The pure rules of the sweep (docs/plan/worktree-sweep/spec.md).

describe("scanPublished", () => {
  const publicRepo = { isPrivate: false, otherRepos: ["otherproj"] };
  const clean = { agent: "builder", thread: "task:t_1" };

  it.each([
    ["the thread", { ...clean, thread: "fix-otherproj" }],
    ["the agent name", { ...clean, agent: "otherproj" }],
    ["the PR title", { ...clean, title: "copy from otherproj" }],
  ])("names why a public push must not publish %s", (_, input) => {
    expect(scanPublished(input, publicRepo)).toEqual(expect.any(String));
  });

  it("lets a private repository publish another repository's name", () => {
    const input = { ...clean, thread: "fix-otherproj" };
    expect(scanPublished(input, { ...publicRepo, isPrivate: true })).toBeNull();
  });

  it("ignores the words of the fixed PR text and branch prefix", () => {
    const otherRepos = ["sweep", "agentbus"];
    expect(scanPublished(clean, { isPrivate: false, otherRepos })).toBeNull();
  });
});

describe("names", () => {
  it("reads an instance worktree folder", () => {
    expect(parseWorktreeFolder("builder@task@t_1")).toEqual({
      agent: "builder",
      thread: "task:t_1",
      folder: "builder@task@t_1",
      branch: "agent/builder@task@t_1",
    });
    expect(parseWorktreeFolder("audio.dev@th1")).toMatchObject({
      agent: "audio.dev",
      thread: "th1",
    });
  });

  it.each([
    "builder",
    ".no-repo",
    "builder@",
    "@x",
    "builder@a b",
    "builder@task@",
  ])("takes %j for no folder of agentbus", (folder) => {
    expect(parseWorktreeFolder(folder)).toBeNull();
  });

  it("reads an agent branch", () => {
    expect(parseAgentBranch("agent/builder@th1")).toMatchObject({
      agent: "builder",
      thread: "th1",
      branch: "agent/builder@th1",
    });
  });

  it.each(["agent/builder", "main", "feature/x@y"])(
    "takes %j for no branch of agentbus",
    (branch) => {
      expect(parseAgentBranch(branch)).toBeNull();
    },
  );

  it("turns a name's thread part into its thread", () => {
    expect(threadOfPart("task@t_1")).toBe("task:t_1");
    expect(threadOfPart("abc")).toBe("abc");
  });

  it("names the push branch after the task or thread and the short sha", () => {
    expect(pushBranch("task:t_1", "0123456789abcdef")).toBe(
      "agentbus/t_1-0123456",
    );
    expect(pushBranch("th1", "0123456789abcdef")).toBe("agentbus/th1-0123456");
  });
});

// A commit that is nowhere: on no remote, in no PR, in no other branch.
const tip = (facts: Partial<TipFacts> = {}): TipFacts => ({
  onDefault: false,
  landed: false,
  pr: null,
  onRemote: false,
  remoteBranch: null,
  noChange: false,
  outerTip: null,
  localBranches: [],
  ...facts,
});

describe("what may happen to a commit", () => {
  it("is pushed with a PR when it is nowhere else", () => {
    expect(tipOutcome(tip()).action).toBe("push-pr");
  });

  it("is removed when it is on the default branch", () => {
    expect(tipOutcome(tip({ onDefault: true })).action).toBe("remove");
  });

  it("is removed when it landed, even if GitHub could not be asked", () => {
    expect(tipOutcome(tip({ landed: true })).action).toBe("remove");
    expect(tipOutcome(tip({ landed: true, pr: "unknown" })).action).toBe(
      "remove",
    );
  });

  it("is removed when its closed PR's commit is still on the remote", () => {
    const pr = { number: 7, state: "closed" } as const;
    expect(tipOutcome(tip({ pr, onRemote: true })).action).toBe("remove");
  });

  it("is kept, never pushed again, when a closed PR's remote branch was deleted", () => {
    const pr = { number: 7, state: "closed" } as const;
    const outcome = tipOutcome(tip({ pr, onRemote: false }));
    expect(outcome.action).toBe("keep");
    expect(outcome.reason).toContain("7");
  });

  it("is removed when an open PR holds it on the remote", () => {
    const pr = { number: 7, state: "open" } as const;
    expect(tipOutcome(tip({ pr, onRemote: true })).action).toBe("remove");
  });

  it("is kept when GitHub could not be asked", () => {
    expect(tipOutcome(tip({ pr: "unknown" })).action).toBe("keep");
    const remoteBranch = { name: "topic", exact: true };
    expect(tipOutcome(tip({ pr: "unknown", remoteBranch })).action).toBe(
      "keep",
    );
  });

  it("is kept when it changes nothing", () => {
    expect(tipOutcome(tip({ noChange: true })).action).toBe("keep");
  });

  it("gets a PR from the remote branch it is the head of", () => {
    const remoteBranch = { name: "topic", exact: true };
    expect(tipOutcome(tip({ remoteBranch }))).toMatchObject({
      action: "open-pr",
      branch: "topic",
    });
  });

  it("is kept when a remote branch holds it below its head", () => {
    const remoteBranch = { name: "topic", exact: false };
    expect(tipOutcome(tip({ remoteBranch })).action).toBe("keep");
  });

  it("waits for another agentbus tip that holds it", () => {
    expect(tipOutcome(tip({ outerTip: "abc" }))).toMatchObject({
      action: "wait",
      for: "abc",
    });
  });

  it("is kept when the human's own branch holds it", () => {
    const outcome = tipOutcome(tip({ localBranches: ["wip"] }));
    expect(outcome.action).toBe("keep");
    expect(outcome.reason).toContain("wip");
  });

  it("removes a local copy only when every one of its tips may go", () => {
    const remove: Outcome = { action: "remove", reason: "r" };
    const keep: Outcome = { action: "keep", reason: "k" };
    expect(removable([])).toBe(false);
    expect(removable([remove, remove])).toBe(true);
    expect(removable([remove, keep])).toBe(false);
  });
});

describe("landed by squash or rebase", () => {
  const file = (blob: string, mode = "100644"): FileState => ({ mode, blob });
  const files = (entries: Record<string, FileState>) =>
    new Map(Object.entries(entries));
  const commit = (sha: string, entries: Record<string, FileState>) => ({
    sha,
    files: files(entries),
  });
  const changed = files({ a: file("a1"), b: file("b1", "100755") });
  const squash = commit("s1", { a: file("a1"), b: file("b1", "100755") });

  it("finds the squash commit with the same blobs and modes", () => {
    expect(landedCommit(changed, [squash])).toBe("s1");
  });

  it("keeps the earlier commit when main edits a file again", () => {
    const later = commit("s2", { a: file("a2") });
    expect(landedCommit(changed, [squash, later])).toBe("s1");
  });

  it("is not landed when a blob differs", () => {
    const other = commit("s1", {
      a: file("a1-whitespace"),
      b: file("b1", "100755"),
    });
    expect(landedCommit(changed, [other])).toBeNull();
  });

  it("is not landed when a mode differs", () => {
    const other = commit("s1", { a: file("a1"), b: file("b1") });
    expect(landedCommit(changed, [other])).toBeNull();
  });

  it("is not landed when a file is missing", () => {
    expect(landedCommit(changed, [commit("s1", { a: file("a1") })])).toBeNull();
  });

  it("needs main to delete a file the tip deleted", () => {
    const deleted = files({ a: null });
    expect(landedCommit(deleted, [commit("s1", { a: null })])).toBe("s1");
    expect(landedCommit(deleted, [commit("s1", { b: file("b1") })])).toBeNull();
  });

  it("finds the last of the commits of a rebase", () => {
    const commits = [
      commit("r1", { a: file("a1") }),
      commit("r2", { b: file("b1", "100755") }),
    ];
    expect(landedCommit(changed, commits)).toBe("r2");
  });

  it("is not landed when one file is overwritten before the other arrives", () => {
    const commits = [
      commit("r1", { a: file("a1") }),
      commit("r2", { a: file("a2") }),
      commit("r3", { b: file("b1", "100755") }),
    ];
    expect(landedCommit(changed, commits)).toBeNull();
  });

  it("is not landed when the tip has no net change", () => {
    expect(landedCommit(new Map(), [squash])).toBeNull();
  });
});

describe("landed by a merged PR", () => {
  const pr: MergedPr = {
    number: 12,
    base: "main",
    containsTip: true,
    mergeOnDefault: true,
    mergedAt: 2000,
  };

  it("names the PR that merged the tip into the default branch", () => {
    expect(landedPr(1000, [pr], "main")).toBe(12);
    expect(landedPr(2000, [pr], "main")).toBe(12);
  });

  it.each([
    ["has another base", { base: "release" }],
    ["does not hold the tip", { containsTip: false }],
    ["has its merge off the default branch", { mergeOnDefault: false }],
    ["merged before the tip was committed", { mergedAt: 999 }],
  ])("does not count a PR that %s", (_name, broken) => {
    expect(landedPr(1000, [{ ...pr, ...broken }], "main")).toBeNull();
  });
});

describe("what a push may carry", () => {
  const commit = (part: Partial<OutgoingCommit> = {}): OutgoingCommit => ({
    sha: "c1",
    message: "fix: x",
    paths: ["src/a.ts"],
    added: ["export const a = 1;"],
    ...part,
  });
  const open = { isPrivate: false, otherRepos: [] as string[] };
  // Built by concatenation, so this file holds no literal secret.
  const url = "https://user:" + "pw123456" + "@host/x";

  it("lets a clean commit through", () => {
    expect(scanOutgoing([commit()], open)).toBeNull();
  });

  it("stops a key in an intermediate commit, without quoting it", () => {
    const key = "ghp_" + "a".repeat(36);
    const reason = scanOutgoing(
      [commit(), commit({ added: [`token = "${key}"`] }), commit()],
      open,
    );
    expect(reason).toEqual(expect.any(String));
    expect(reason).not.toContain(key);
  });

  it.each([
    ["an AWS access key", "AKIA" + "ABCDEFGH12345678"],
    ["an Anthropic key", "sk-ant-" + "api03-" + "a".repeat(40)],
    ["a private key", "-----BEGIN " + "RSA PRIVATE KEY-----"],
    ["a URL with a password", url],
  ])("stops %s in an added line", (_name, line) => {
    expect(scanOutgoing([commit({ added: [line] })], open)).toEqual(
      expect.any(String),
    );
  });

  it("stops a URL with a password in a message", () => {
    expect(scanOutgoing([commit({ message: `see ${url}` })], open)).toEqual(
      expect.any(String),
    );
  });

  it.each([".env", "config/id_rsa", "certs/server.pem"])(
    "stops the secret file %s",
    (path) => {
      expect(scanOutgoing([commit({ paths: [path] })], open)).toEqual(
        expect.any(String),
      );
    },
  );

  it("lets look-alikes through", () => {
    const harmless = commit({
      paths: [".env.example"],
      added: [
        "task-runner-configuration-for-everything",
        "https://github.com/a/b",
      ],
    });
    expect(scanOutgoing([harmless], open)).toBeNull();
  });

  it("stops another repository's name unless the repo is private", () => {
    const commits = [commit({ message: "copy from acme-billing" })];
    const otherRepos = ["acme-billing"];
    expect(scanOutgoing(commits, { isPrivate: false, otherRepos })).toEqual(
      expect.any(String),
    );
    expect(scanOutgoing(commits, { isPrivate: true, otherRepos })).toBeNull();
  });

  it("does not take a longer word for another repository's name", () => {
    const commits = [commit({ message: "the acme-billingsystem" })];
    expect(
      scanOutgoing(commits, {
        isPrivate: false,
        otherRepos: ["acme-billing"],
      }),
    ).toBeNull();
  });
});

describe("the draft PR's text", () => {
  it("takes the subject as title and names the agent's short name, task and commits", () => {
    const { title, body } = prText({
      agent: "audio.dev",
      thread: "task:t_9",
      commits: 3,
      subject: "fix: x",
    });
    expect(title).toBe("fix: x");
    expect(body).toContain("dev");
    expect(body).toContain("t_9");
    expect(body).toContain("3");
    expect(body).not.toContain("audio");
  });

  it("names the branch instead of the thread when given one", () => {
    const { body } = prText({
      agent: "builder",
      thread: "builder-some-fix",
      branch: "agent/builder-some-fix",
      commits: 1,
      subject: "fix: x",
    });
    expect(body.split("\n")).toContain("- Branch: agent/builder-some-fix");
    expect(body).not.toContain("Thread:");
  });
});
