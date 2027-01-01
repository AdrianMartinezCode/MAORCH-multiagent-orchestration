// The items of one repository for the worktree and branch sweep's plan: which
// worktrees and branches are the sweep's, when each was last written to and
// which pushes would publish a held item's work.
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import {
  folderBlockers,
  KEPT_TASK,
  MISSING_FOLDER,
} from "../../../core/worktree/domain/model/folder-blockers.ts";
import {
  agentbusBranch,
  type InstanceName,
  parseAgentBranch,
  parseWorktreeFolder,
} from "../../../core/worktree/domain/model/instance-name.ts";
import type {
  Branch,
  LocalRepo,
  RemoteFacts,
  WorktreeState,
} from "../../../core/worktree/domain/model/repo-facts.ts";
import type {
  Found,
  SweepItem,
} from "../../../core/worktree/domain/model/sweep-plan.ts";
import { CheckKeptAfterTimeoutQuery } from "../../../core/worktree/queries/check-kept-after-timeout/check-kept-after-timeout.query.ts";
import { message } from "./sweep-exec.ts";
import { type ProcessScan, whyInUse } from "./sweep-in-use.ts";
import { readWorktree } from "./sweep-local-facts.ts";
import type { SweepPorts } from "./sweep-ports.ts";
import { unpublishedCommits } from "./sweep-push-facts.ts";
import { recentIn } from "./sweep-recent.ts";

/** The instance and static worktrees and `agent/` branches of one repo. */
export async function findItems(
  deps: Pick<SweepPorts, "checkKeptAfterTimeout"> & { now?: () => number },
  repo: LocalRepo,
  root: string,
  folderRepo: ReadonlyMap<string, string>,
  agents: readonly AgentId[],
  processes: ProcessScan,
): Promise<{ instances: Found[]; statics: SweepItem[] }> {
  const registered = new Map(
    repo.worktrees.flatMap((w, index) =>
      dirname(w.path) === root
        ? [[basename(w.path), { ...w, main: index === 0 }] as const]
        : [],
    ),
  );
  const names = new Map<string, InstanceName>();
  const statics: SweepItem[] = [];
  for (const [folder, w] of registered) {
    const name = parseWorktreeFolder(folder);
    if (name) names.set(folder, name);
    else if (!folder.includes("@") && !w.main) {
      statics.push({
        repo: repo.commonDir,
        folder,
        kind: "static",
        path: w.path,
        head: { sha: w.head, branch: w.branch },
        branch: null,
        tips: [],
        action: "keep",
        reason: "a static agent's own worktree is reused",
        held: null,
        moveRuns: false,
      });
    }
  }
  const branches = new Map(repo.branches.map((b) => [b.name, b]));
  for (const b of repo.branches) {
    const name = agentbusBranch(b.name, agents);
    if (name) names.set(name.folder, name);
  }

  const instances: Found[] = [];
  for (const name of names.values()) {
    // A loose branch has no folder, also when one happens to share its name.
    const w = parseAgentBranch(name.branch)
      ? registered.get(name.folder)
      : undefined;
    const path = w?.path ?? null;
    let status: WorktreeState | null = null;
    let refusal: string | null = null;
    // Also for a branch with no worktree.
    const blockers = deps.checkKeptAfterTimeout.execute(
      new CheckKeptAfterTimeoutQuery(name.thread),
    )
      ? [KEPT_TASK]
      : [];
    if (w && path !== null) {
      const owner = folderRepo.get(name.folder);
      if (w.main) refusal = "the folder is a clone, not a worktree";
      else if (owner !== undefined && owner !== repo.commonDir) {
        refusal = "the folder now belongs to another repository";
      } else if (existsSync(path)) {
        try {
          status = await readWorktree(path);
          blockers.push(...folderBlockers(status, w.locked));
        } catch (error) {
          refusal = `the worktree cannot be read: ${message(error)}`;
        }
      } else {
        if (w.locked) blockers.push("the worktree is locked");
        blockers.push(MISSING_FOLDER);
      }
    }
    if (path !== null) {
      const live = [
        await whyInUse(processes, path),
        await recentIn(path, deps.now?.() ?? Date.now()),
      ];
      blockers.push(...live.filter((why) => why !== null));
    }
    const elsewhere = repo.worktrees.find(
      (other) => other.branch === name.branch && other.path !== path,
    );
    if (elsewhere) {
      refusal ??= `${name.branch} is checked out in ${elsewhere.path}`;
    }
    const branch = branches.get(name.branch);
    instances.push({
      name,
      path,
      head: status
        ? { sha: status.head, branch: status.branch }
        : w
          ? { sha: w.head, branch: w.branch }
          : null,
      branch: branch ? { name: branch.name, sha: branch.sha } : null,
      status,
      refusal,
      blockers,
    });
  }
  return { instances, statics };
}

const mtimeOf = (path: string) =>
  statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0;

/** The end of a reflog line before its message: `<email> <seconds> <zone>`. */
const REFLOG_TIME = /> (\d+) [+-]\d{4}$/;

/** The time of a reflog's last entry; the file's mtime when that cannot be read. */
function reflogTime(path: string): number {
  const written = mtimeOf(path);
  if (written === 0) return 0;
  try {
    const last = readFileSync(path, "utf8").trimEnd().split("\n").at(-1) ?? "";
    const time = REFLOG_TIME.exec(last.split("\t", 1)[0] ?? "")?.[1];
    return time ? Number(time) * 1000 : written;
  } catch {
    return written;
  }
}

/**
 * When the folder or its branch was last written to; 0 when neither is there.
 * The reflog counts by its last entry, not its mtime: `git reflog expire`, which
 * `git gc` runs, rewrites every reflog file.
 */
export function diskTime(
  commonDir: string,
  path: string | null,
  branch: string,
): number {
  return Math.max(
    path ? mtimeOf(path) : 0,
    reflogTime(join(commonDir, "logs", "refs", "heads", branch)),
    // Written with the branch also where git keeps no reflog.
    mtimeOf(join(commonDir, "refs", "heads", branch)),
  );
}

/**
 * Says why a push of a commit must wait because it would publish a held item's
 * commit too; undefined when it would not. Only held items are waited for, so
 * no two items wait for each other.
 */
export async function heldCommits(
  dir: string,
  remote: RemoteFacts,
  items: readonly SweepItem[],
  own: readonly Branch[],
): Promise<(sha: string) => string | undefined> {
  const held = items.filter((item) => item.held !== null);
  const pushes = items.some((item) =>
    item.tips.some((t) => t.outcome.action === "push-pr"),
  );
  if (held.length === 0 || !pushes) return () => undefined;
  const publishedBy = await unpublishedCommits(
    dir,
    remote,
    items.flatMap((item) => item.tips.map((t) => t.sha)),
    own,
  );
  const holders = new Map<string, SweepItem>();
  for (const item of held) {
    for (const { sha } of item.tips) {
      for (const commit of publishedBy(sha)) holders.set(commit, item);
    }
  }
  return (sha) => {
    for (const commit of publishedBy(sha)) {
      const item = holders.get(commit);
      if (item) {
        return `holds commit ${commit.slice(0, 7)} of ${item.folder}, which is held: ${item.held}`;
      }
    }
    return undefined;
  };
}
