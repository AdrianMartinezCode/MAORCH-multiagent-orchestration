// What the worktree and branch sweep checks before a commit gets out: the plan
// asks it, and the apply asks it again right before a push or a pull request.
import { basename } from "node:path";
import {
  type InstanceName,
  inAgentNamespace,
  parseAgentBranch,
  parseWorktreeFolder,
  pushBranch,
} from "../../../core/worktree/domain/model/instance-name.ts";
import {
  type PushTarget,
  prText,
  scanOutgoing,
  scanPublished,
} from "../../../core/worktree/domain/model/push-scan.ts";
import type {
  LocalRepo,
  RemoteFacts,
} from "../../../core/worktree/domain/model/repo-facts.ts";
import type { SweepTip } from "../../../core/worktree/domain/model/sweep-plan.ts";
import type { FindHuntOriginPort } from "../../../core/worktree/ports/in/find-hunt-origin.port.ts";
import { FindHuntOriginQuery } from "../../../core/worktree/queries/find-hunt-origin/find-hunt-origin.query.ts";
import { git, message } from "./sweep-exec.ts";
import {
  notOnDefault,
  otherRepoNames,
  outgoingCommits,
  unpublishedNames,
} from "./sweep-push-facts.ts";

/**
 * Why a commit must not be pushed or given a PR because of a bug hunt, or null.
 * A hunt's reproductions stay off a repository not confirmed private, also in
 * another item's commits that hold them.
 */
export function huntCheck(
  findHuntOrigin: FindHuntOriginPort,
  repo: LocalRepo,
  remote: RemoteFacts,
) {
  const originOf = findHuntOrigin.execute(new FindHuntOriginQuery());
  const kept = "kept off a repository not confirmed private";
  let hunted: Set<string> | undefined;

  const read = async (): Promise<Set<string>> => {
    const tips = repo.worktrees.flatMap((w) => {
      const name = parseWorktreeFolder(basename(w.path));
      return name && w.head && originOf(name) ? [w.head] : [];
    });
    for (const b of repo.branches) {
      const name = parseAgentBranch(b.name);
      // A loose branch has no task tree to show it is no hunt's.
      if (name ? originOf(name) : inAgentNamespace(b.name)) tips.push(b.sha);
    }
    return notOnDefault(repo.commonDir, remote, tips);
  };

  return async (name: InstanceName, sha: string): Promise<string | null> => {
    if (remote.isPrivate) return null;
    const why = originOf(name);
    if (why !== null) return `${why}: ${kept}`;
    hunted ??= await read();
    if (hunted.size === 0) return null;
    const shared = [
      ...(await notOnDefault(repo.commonDir, remote, [sha])),
    ].find((commit) => hunted?.has(commit));
    return shared
      ? `holds commit ${shared.slice(0, 7)}, which is or may be a bug hunt's: ${kept}`
      : null;
  };
}

export const pushTarget = async (
  repo: string,
  remote: RemoteFacts,
  knownRepos: readonly string[],
): Promise<PushTarget> => ({
  isPrivate: remote.isPrivate,
  otherRepos: remote.isPrivate
    ? []
    : await unpublishedNames(
        repo,
        remote.defaultSha,
        otherRepoNames(repo, knownRepos, remote.url),
      ),
});

/**
 * The title and body of the sweep's PR for `sha`, or why they or the branch
 * name must not be published.
 */
export async function pullRequestFor(
  repo: string,
  remote: RemoteFacts,
  sha: string,
  name: InstanceName,
  knownRepos: readonly string[],
): Promise<{ title: string; body: string } | { keep: string }> {
  const commits = await git(repo, [
    "rev-list",
    "--count",
    `${remote.defaultSha}..${sha}`,
  ]);
  const subject = await git(repo, [
    "log",
    "-1",
    "--no-show-signature",
    "--format=%s",
    sha,
  ]);
  const text = prText({
    agent: name.agent,
    thread: name.thread,
    commits: Number(commits),
    subject: subject.trim(),
    // A loose branch has no thread.
    ...(!parseAgentBranch(name.branch) && { branch: name.branch }),
  });
  const unsafe = scanPublished(
    { ...name, title: text.title },
    await pushTarget(repo, remote, knownRepos),
  );
  return unsafe === null ? text : { keep: unsafe };
}

/** A push only goes ahead when nothing it publishes is secret. */
export async function scannedPush(
  repo: string,
  remote: RemoteFacts,
  tip: SweepTip,
  name: InstanceName,
  knownRepos: readonly string[],
): Promise<SweepTip> {
  const keep = (reason: string): SweepTip => ({
    sha: tip.sha,
    outcome: { action: "keep", reason },
  });
  try {
    const commits = await outgoingCommits(repo, remote, tip.sha);
    const target = await pushTarget(repo, remote, knownRepos);
    const why = scanOutgoing(commits, target) ?? scanPublished(name, target);
    if (why !== null) return keep(why);
    const branch = pushBranch(name.thread, tip.sha);
    return { ...tip, push: { branch, commits: commits.length } };
  } catch (error) {
    return keep(message(error));
  }
}
