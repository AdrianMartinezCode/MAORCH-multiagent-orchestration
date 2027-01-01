import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { worktreeName } from "../../src/core/worktree/domain/model/instance-name.ts";
import { GitPluginLandingGateway } from "../../src/features/plugins/adapters/out/git/git-plugin-landing.gateway.ts";
import { LandingGitError } from "../../src/features/plugins/domain/errors/landing-git.error.ts";

let dir: string;
let sha: string;
const gateway = new GitPluginLandingGateway();
const at = () => ({ checkout: dir, source: "work", sha });

function git(...args: string[]): string {
  const id = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
  return execFileSync("git", ["-C", dir, ...id, ...args], {
    encoding: "utf8",
  }).trim();
}

function commit(files: string[]): string {
  for (const f of files) writeFileSync(join(dir, f), `${f}\n`);
  git("add", "-A");
  git("commit", "-qm", "c");
  return git("rev-parse", "HEAD");
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "landing-"));
  git("init", "-q", "-b", "main");
  mkdirSync(join(dir, ".agentbus", "agents", "x"), { recursive: true });
  commit(["base"]);
  git("checkout", "-qb", "work");
  sha = commit([
    ".agentbus/agent.ts",
    ".agentbus/agents/x/events.json",
    ".agentbus/a.md",
  ]);
  git("checkout", "-q", "main");
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("GitPluginLandingGateway", () => {
  it("names the task branch of an agent's thread", () => {
    expect(gateway.taskBranch("dev", "task:t_1")).toBe(
      worktreeName("dev", "task:t_1").branch,
    );
  });

  it("gives a branch's commit, undefined when it is missing, and HEAD", () => {
    expect(gateway.branchHead(dir, "work")).toBe(sha);
    expect(gateway.branchHead(dir, "nope")).toBeUndefined();
    expect(gateway.head(dir)).toBe(git("rev-parse", "main"));
  });

  it("reads the fact of each check", () => {
    expect(gateway.read("source", at())).toEqual({
      check: "source",
      head: sha,
    });
    expect(gateway.read("branch", at())).toEqual({
      check: "branch",
      current: "main",
    });
    expect(gateway.read("clean", at())).toEqual({ check: "clean", status: "" });
    writeFileSync(join(dir, "loose"), "x");
    expect(gateway.read("clean", at())).toEqual({
      check: "clean",
      status: "?? loose",
    });
    expect(gateway.read("fast_forward", at())).toEqual({
      check: "fast_forward",
      fastForward: true,
    });
    commit(["other"]);
    expect(gateway.read("fast_forward", at())).toEqual({
      check: "fast_forward",
      fastForward: false,
    });
  });

  it("marks the changed paths the trust hash covers", () => {
    const added = (path: string, covered: boolean) => ({
      oldMode: "000000",
      newMode: "100644",
      path,
      covered,
    });
    expect(gateway.read("paths", at())).toEqual({
      check: "paths",
      changes: [
        added(".agentbus/a.md", false),
        added(".agentbus/agent.ts", true),
        added(".agentbus/agents/x/events.json", true),
      ],
    });
  });

  it("fast-forwards the checkout to the commit", () => {
    gateway.fastForward(dir, sha);
    expect(git("rev-parse", "HEAD")).toBe(sha);
    expect(readFileSync(join(dir, ".agentbus", "a.md"), "utf8")).toContain(
      "a.md",
    );
  });

  it("turns a git failure into a refusal that names what failed", () => {
    rmSync(join(dir, ".git"), { recursive: true });
    const read = () => gateway.read("branch", at());
    expect(read).toThrow(LandingGitError);
    expect(read).toThrow("land_plugin: reading the checkout's branch failed:");
  });
});
