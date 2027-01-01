import { ListAgentSpecsQuery } from "../../../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import type { ApprovalUseCases, EntityDeps } from "../../../core/app/act.ts";
import { cancelThread } from "../../../core/app/cancel.ts";
import type { AnnounceEndedThreadsPort } from "../../../core/message/ports/in/announce-ended-threads.port.ts";
import type { DismissStaleWaitsPort } from "../../../core/message/ports/in/dismiss-stale-waits.port.ts";
import type { EndThreadPort } from "../../../core/message/ports/in/end-thread.port.ts";
import type { AnswerQuestionPort } from "../../../core/question/ports/in/answer-question.port.ts";
import type { ListPendingQuestionsPort } from "../../../core/question/ports/in/list-pending-questions.port.ts";
import type { ApplyTaskChangesPort } from "../../../core/task/ports/in/apply-task-changes.port.ts";
import type { CancelThreadTaskPort } from "../../../core/task/ports/in/cancel-thread-task.port.ts";
import type { Store } from "../../../ports/store/store.ts";
import { defaultWorktreesDir } from "../../out/claude/instances.ts";
import type { SweepEntry } from "../../out/git/sweep-apply.ts";
import { ghCli } from "../../out/git/sweep-facts.ts";
import {
  findRepos,
  planSweep,
  type SweepStore,
} from "../../out/git/sweep-plan.ts";
import {
  lastSweep,
  noPrAttempts,
  reposWithSaved,
  runSweep,
} from "../../out/git/sweep-run.ts";
import { restoreSaved } from "../../out/git/sweep-saved.ts";

export type CommandContext = {
  /** All the ports: `run` and `serve` hand them to the stack (`main/run.ts`). */
  store: Store;
  /** The task's use cases a command needs; `serve`'s stack builds its own. */
  tasks: {
    applyTaskChanges: ApplyTaskChangesPort;
    cancelThreadTask: CancelThreadTaskPort;
    endThread: EndThreadPort;
    dismissStaleWaits: DismissStaleWaitsPort;
    announceEndedThreads: AnnounceEndedThreadsPort;
    answerQuestion: AnswerQuestionPort;
    listPendingQuestions: ListPendingQuestionsPort;
  };
  /** The approval's use cases a command needs. */
  approvals: Pick<ApprovalUseCases, "listPending" | "decide">;
  /** The database file, locked by `run` and `serve` (ADR 0099). */
  db?: string;
  agentsDir: string;
  out: (line: string) => void;
  /**
   * Maintenance only `serve` asks for. `start` calls it once it holds the
   * database lock, before it recovers claims and before the server listens.
   */
  repair?: () => void;
} & EntityDeps;

/** A bad command line: the usage text follows the message, exit code 2. */
export class UsageError extends Error {}

/**
 * Cancels a thread's queued and running messages (ADR 0058). From the CLI a
 * running turn is not killed, but it can no longer commit.
 */
export function cancel(ctx: CommandContext, thread: string): void {
  const { messageIds, dismissed } = cancelThread(
    { store: ctx.store, tasks: ctx.tasks },
    thread,
  );
  const also = dismissed
    ? ` and dismissed ${dismissed} approval(s) or question(s)`
    : "";
  ctx.out(
    messageIds.length === 0 && dismissed === 0
      ? `nothing to cancel in thread ${thread}`
      : `cancelled ${messageIds.length} message(s)${also} in thread ${thread}`,
  );
}

/**
 * Shows what the worktree and branch sweep would do with each item
 * (docs/plan/worktree-sweep/spec.md). It does not fetch and changes nothing.
 */
export async function worktreesPlan(
  ctx: Pick<CommandContext, "agentsDir" | "agents" | "out"> & {
    store: SweepStore;
  },
  opts: { worktreesDir?: string; dataDir?: string; json?: boolean } = {},
): Promise<void> {
  const plan = await planSweep({
    store: ctx.store,
    specs: () => ctx.agents.listSpecs.execute(new ListAgentSpecsQuery()),
    worktreesDir: opts.worktreesDir ?? defaultWorktreesDir(ctx.agentsDir),
    gh: ghCli(),
    fetch: false,
    // So that the PRs shown are those a sweep would try.
    ...(opts.dataDir && { noPr: await noPrAttempts(opts.dataDir) }),
  });
  if (opts.json) {
    ctx.out(JSON.stringify(plan));
    return;
  }
  const list = (repo: string | null) => {
    for (const i of plan.items.filter((i) => i.repo === repo)) {
      ctx.out(`${i.folder}  ${i.action}  ${i.reason}`);
    }
  };
  for (const repo of plan.repos) {
    ctx.out(`repo ${repo.commonDir}`);
    if (repo.error !== null) ctx.out(repo.error);
    list(repo.commonDir);
    if (repo.evalTrials > 0) {
      ctx.out(`eval trial worktrees: ${repo.evalTrials}`);
    }
  }
  list(null);
  const totals = Object.entries(plan.totals).map(([a, n]) => `${a} ${n}`);
  ctx.out(`totals: ${totals.join(", ")}`);
  printUnread(ctx.out, plan.unreadProcesses);
}

/** Says how much the check of folders in use could not see. */
function printUnread(out: (line: string) => void, unread: number): void {
  if (unread === 0) return;
  out(
    `${unread} processes of other users could not be inspected: only their mounts and command lines were checked`,
  );
}

/** One line per thing a sweep did, then how many of each. */
function printSweep(
  out: (line: string) => void,
  entries: readonly SweepEntry[],
): void {
  const totals = { removed: 0, "pr-opened": 0, kept: 0, waiting: 0 };
  for (const e of entries) {
    totals[e.action]++;
    const details = [
      e.reason,
      ...(e.pr ? [e.pr] : []),
      ...(e.movedTo
        ? [`ignored or untracked files moved to ${e.movedTo}`]
        : []),
    ];
    out(`${e.folder}  ${e.action}  ${details.join("  ")}`);
  }
  const counts = Object.entries(totals).map(([a, n]) => `${a} ${n}`);
  out(`totals: ${counts.join(", ")}`);
}

/** Runs one sweep now: it removes, pushes and opens draft PRs. */
export async function worktreesPrune(
  ctx: Pick<CommandContext, "agentsDir" | "agents" | "out"> & {
    store: SweepStore;
  },
  dataDir: string,
  opts: { worktreesDir?: string } = {},
): Promise<void> {
  const { entries, unreadProcesses } = await runSweep({
    store: ctx.store,
    specs: () => ctx.agents.listSpecs.execute(new ListAgentSpecsQuery()),
    worktreesDir: opts.worktreesDir ?? defaultWorktreesDir(ctx.agentsDir),
    dataDir,
  });
  printSweep(ctx.out, entries);
  printUnread(ctx.out, unreadProcesses);
}

/**
 * Puts back a branch a sweep removed, in every repo that saved `name`; true
 * when it is there again. It never overwrites a branch.
 */
export async function worktreesRestore(
  ctx: Pick<CommandContext, "agentsDir" | "agents" | "out"> & {
    store: SweepStore;
  },
  dataDir: string,
  name: string,
  opts: { worktreesDir?: string } = {},
): Promise<boolean> {
  const { knownRepos } = await findRepos({
    store: ctx.store,
    specs: () => ctx.agents.listSpecs.execute(new ListAgentSpecsQuery()),
    worktreesDir: opts.worktreesDir ?? defaultWorktreesDir(ctx.agentsDir),
  });
  // A repo may be known by nothing but the report once its worktree is gone.
  const repos = new Set([...(await reposWithSaved(dataDir)), ...knownRepos]);
  const { ok, lines } = await restoreSaved([...repos], name);
  for (const line of lines) ctx.out(line);
  return ok;
}

/** Prints the last sweep recorded in `dataDir`. */
export async function worktreesReport(
  dataDir: string,
  out: (line: string) => void,
): Promise<void> {
  const entries = await lastSweep(dataDir);
  const [first] = entries;
  if (!first) {
    out("no sweep recorded");
    return;
  }
  out(`sweep ${first.sweep}`);
  printSweep(out, entries);
}
