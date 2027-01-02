// What a landing asks of git and of the checkout. Git runs through the
// self-update adapter's `Exec`.
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  isPluginCodePath,
  pluginCodeFiles,
} from "../../../../../adapters/out/definitions/plugin-code.ts";
import {
  type Exec,
  execReal,
} from "../../../../../adapters/out/system/self-update.ts";
import { PLUGIN_DIR } from "../../../../../core/plugin/domain/model/plugin-root.ts";
import { worktreeName } from "../../../../../core/worktree/domain/model/instance-name.ts";
import { LandingGitError } from "../../../domain/errors/landing-git.error.ts";
import type {
  LandingChange,
  LandingCheck,
  LandingFact,
} from "../../../domain/model/landing.ts";
import type { PluginLandingGateway } from "../../../ports/out/plugin-landing.gateway.ts";

/** The files the trust hash pins in what `checkout` holds now: code the plugin's agents import counts too. */
function pinnedNow(checkout: string): Set<string> {
  const dir = join(checkout, PLUGIN_DIR);
  if (!existsSync(dir)) return new Set();
  return new Set(pluginCodeFiles(dir).map((f) => `${PLUGIN_DIR}/${f}`));
}

/** `git diff --raw -z`: `:<old mode> <new mode> <old id> <new id> <status>\0<path>\0` per change. */
function parseRaw(out: string): Omit<LandingChange, "covered">[] {
  const parts = out.split("\0").filter((p) => p !== "");
  const changes: Omit<LandingChange, "covered">[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const [oldMode = "", newMode = ""] = (parts[i] ?? "")
      .replace(/^:/, "")
      .split(" ");
    changes.push({ oldMode, newMode, path: parts[i + 1] ?? "" });
  }
  return changes;
}

/** `run`, with a failure named as the step of the landing that failed. */
function step<T>(what: string, run: () => T): T {
  try {
    return run();
  } catch (e) {
    const err = e as { stderr?: unknown; message: string };
    throw new LandingGitError(
      `land_plugin: ${what} failed: ${String(err.stderr ?? err.message).trim()}`,
    );
  }
}

export class GitPluginLandingGateway implements PluginLandingGateway {
  constructor(private readonly exec: Exec = execReal) {}

  /** As `ensureWorktree` names it. */
  taskBranch(agentId: string, threadId: string): string {
    return worktreeName(agentId, threadId).branch;
  }

  branchHead(checkout: string, branch: string): string | undefined {
    try {
      return this.git(
        checkout,
        "rev-parse",
        "--verify",
        `refs/heads/${branch}`,
      );
    } catch {
      return undefined;
    }
  }

  head(checkout: string): string {
    return step("reading HEAD", () => this.git(checkout, "rev-parse", "HEAD"));
  }

  read(
    check: LandingCheck,
    at: { checkout: string; source: string; sha: string },
  ): LandingFact {
    const { checkout, source, sha } = at;
    switch (check) {
      case "source":
        return { check, head: this.branchHead(checkout, source) };
      case "branch":
        return {
          check,
          current: step("reading the checkout's branch", () =>
            this.git(checkout, "branch", "--show-current"),
          ),
        };
      case "clean":
        return {
          check,
          status: step("reading the checkout's status", () =>
            this.git(
              checkout,
              "status",
              "--porcelain",
              "--untracked-files=all",
            ),
          ),
        };
      case "fast_forward":
        return { check, fastForward: this.isAncestor(checkout, sha) };
      case "paths":
        return { check, changes: this.changes(checkout, sha) };
    }
  }

  fastForward(checkout: string, sha: string): void {
    step("the fast-forward", () =>
      this.git(checkout, "merge", "--ff-only", sha),
    );
  }

  private git(checkout: string, ...args: string[]): string {
    return this.exec("git", ["-C", checkout, ...args], checkout);
  }

  private isAncestor(checkout: string, sha: string): boolean {
    return step("checking the ancestry", () => {
      try {
        this.git(checkout, "merge-base", "--is-ancestor", "HEAD", sha);
        return true;
      } catch (e) {
        // Exit 1 is git's "no"; anything else is a failure.
        if ((e as { status?: number }).status === 1) return false;
        throw e;
      }
    });
  }

  private changes(checkout: string, sha: string): LandingChange[] {
    const changes = parseRaw(
      step("reading the diff", () =>
        this.git(checkout, "diff", "--no-renames", "-z", "--raw", "HEAD", sha),
      ),
    );
    // Nothing to land needs no look at what is pinned.
    if (changes.length === 0) return [];
    const pinned = step("reading the plugin's code", () => pinnedNow(checkout));
    return changes.map((c) => ({
      ...c,
      covered:
        (c.path.startsWith(`${PLUGIN_DIR}/`) &&
          isPluginCodePath(c.path.slice(PLUGIN_DIR.length + 1))) ||
        pinned.has(c.path),
    }));
  }
}
