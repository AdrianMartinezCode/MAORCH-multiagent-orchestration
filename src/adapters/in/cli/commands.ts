import { randomBytes } from "node:crypto";
import { rmSync } from "node:fs";
import { ExternalCaller } from "../../../core/external-caller/domain/model/external-caller.ts";
import { ListAgentSpecsQuery } from "../../../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import type { ApprovalUseCases, EntityDeps } from "../../../core/app/act.ts";
import { cancelThread } from "../../../core/app/cancel.ts";
import { postFromHuman } from "../../../core/app/post.ts";
import type { AnnounceEndedThreadsPort } from "../../../core/message/ports/in/announce-ended-threads.port.ts";
import type { DismissStaleWaitsPort } from "../../../core/message/ports/in/dismiss-stale-waits.port.ts";
import type { EndThreadPort } from "../../../core/message/ports/in/end-thread.port.ts";
import type { AnswerQuestionPort } from "../../../core/question/ports/in/answer-question.port.ts";
import type { ListPendingQuestionsPort } from "../../../core/question/ports/in/list-pending-questions.port.ts";
import type { ApplyTaskChangesPort } from "../../../core/task/ports/in/apply-task-changes.port.ts";
import type { CancelThreadTaskPort } from "../../../core/task/ports/in/cancel-thread-task.port.ts";
import type { Ids } from "../../../ports/ids.ts";
import type { Store } from "../../../ports/store/store.ts";
import { defaultWorktreesDir } from "../../out/claude/instances.ts";
import type { SweepEntry } from "../../out/git/sweep-apply.ts";
import { ghCli } from "../../out/git/sweep-facts.ts";
import { planSweep, type SweepStore } from "../../out/git/sweep-plan.ts";
import { lastSweep, noPrAttempts, runSweep } from "../../out/git/sweep-run.ts";
import { saveToken, tokenFile } from "./bridge-command.ts";
import { formatLogRow } from "./format.ts";
import { hookEntry } from "./notices-hook.ts";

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

/** Enqueues a message from the human and prints its id and thread. */
export function send(
  ctx: CommandContext,
  ids: Ids,
  agent: string,
  body: string,
  thread?: string,
): void {
  const msg = postFromHuman(ctx.store, ctx, { to: agent, body, thread }, ids);
  ctx.out(`${msg.id}  thread ${msg.thread}`);
}

/** Prints messages, gate decisions and final turn texts, oldest first. */
export function log(
  ctx: CommandContext,
  opts: { thread?: string; limit?: number } = {},
): void {
  for (const row of ctx.store.log(opts)) {
    const line = formatLogRow(row);
    if (line) ctx.out(line);
  }
}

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
 * Manages outside callers `external:<name>` (ADR 0066). `add` prints the token
 * once, with the command that registers the server in Claude Code.
 */
export function external(
  ctx: CommandContext,
  action: string,
  name: string | undefined,
  port: number,
  save = false,
  canApprove = false,
): void {
  const { externals } = ctx.store;
  if (action === "list") {
    const all = externals.list();
    if (all.length === 0) ctx.out("no outside callers");
    for (const e of all) {
      const grant = e.canApprove ? "  can approve" : "";
      const trust = e.trustsAnswers ? "  trusts answers" : "";
      ctx.out(
        `external:${e.name}  added ${e.createdAt}  last seen ${e.lastSeenAt ?? "never"}${grant}${trust}`,
      );
    }
    return;
  }
  if (!name) throw new Error(`external ${action} needs <name>`);
  if (action === "hook") {
    ctx.out(
      `Merge this into ~/.claude/settings.json. After each turn it waits for notices of what the session follows and wakes it (ADR 0118). It needs the token saved with external add ${name} --save:`,
    );
    ctx.out(JSON.stringify(hookEntry(name, port), null, 2));
    return;
  }
  // The only way to set the grant (ADR 0093): no route or tool does.
  if (action === "grant" || action === "revoke") {
    const on = action === "grant";
    if (!externals.setCanApprove(name, on)) {
      throw new Error(`no external:${name}`);
    }
    ctx.out(
      on
        ? `external:${name} can now approve and reject actions in its own tasks`
        : `external:${name} can no longer decide approvals`,
    );
    return;
  }
  // The only way to set the trust (ADR 0146): no route or tool does. Per name,
  // so there is no wildcard.
  if (action === "trust-answers" || action === "untrust-answers") {
    const on = action === "trust-answers";
    if (!externals.setTrustAnswers(name, on)) {
      throw new Error(`no external:${name}`);
    }
    ctx.out(
      on
        ? `external:${name}'s relayed answers now reach the agent at once, without Confirm on the page`
        : `external:${name}'s relayed answers wait for Confirm on the page again`,
    );
    return;
  }
  if (action === "remove") {
    rmSync(tokenFile(name), { force: true });
    ctx.out(
      externals.remove(name)
        ? `removed external:${name}; its token no longer works`
        : `no external:${name}`,
    );
    return;
  }
  if (action !== "add") {
    throw new Error(
      `unknown external action '${action}' (add, list, remove, grant, revoke, trust-answers, untrust-answers, hook)`,
    );
  }
  const token = randomBytes(32).toString("base64url");
  externals.add(
    ExternalCaller.create({ name, canApprove, at: new Date().toISOString() }),
    token,
  );
  if (save) {
    ctx.out(
      `added external:${name}; its token is in ${saveToken(name, token)}`,
    );
    ctx.out("");
    ctx.out(
      "For Claude Desktop on Windows, add this to mcpServers in claude_desktop_config.json:",
    );
    ctx.out(JSON.stringify({ agentbus: desktopEntry(name, port) }, null, 2));
    ctx.out("");
    ctx.out(
      `Agents accept its tasks with accepts_tasks_from: [external:${name}] (or "*").`,
    );
    return;
  }
  ctx.out(`added external:${name}. Its token is shown only now:`);
  ctx.out(token);
  ctx.out("");
  ctx.out("Register it in Claude Code (the server must run on this port):");
  ctx.out(
    `claude mcp add --transport http agentbus http://127.0.0.1:${port}/mcp/external --header "Authorization: Bearer ${token}"`,
  );
  ctx.out("");
  ctx.out(
    "Or, with the plugin in plugin/ (tools, skill and a live monitor), set these in the environment Claude Code starts with:",
  );
  ctx.out(`AGENTBUS_URL=http://127.0.0.1:${port}`);
  ctx.out(`AGENTBUS_TOKEN=${token}`);
  ctx.out("");
  ctx.out(
    `Agents accept its tasks with accepts_tasks_from: [external:${name}] (or "*").`,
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
  const { entries } = await runSweep({
    store: ctx.store,
    specs: () => ctx.agents.listSpecs.execute(new ListAgentSpecsQuery()),
    worktreesDir: opts.worktreesDir ?? defaultWorktreesDir(ctx.agentsDir),
    dataDir,
  });
  printSweep(ctx.out, entries);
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

/**
 * The Claude Desktop entry that starts the stdio bridge inside this WSL
 * distribution, from this checkout (ADR 0072). No shell: `--cd` sets the
 * folder and node is named by its full path, since a non-interactive WSL
 * shell does not load nvm.
 */
export function desktopEntry(
  name: string,
  port: number,
  cwd = process.cwd(),
  distro = process.env.WSL_DISTRO_NAME,
  node = process.execPath,
): { command: string; args: string[] } {
  return {
    command: "wsl.exe",
    args: [
      ...(distro ? ["-d", distro] : []),
      "--cd",
      cwd,
      "-e",
      node,
      "node_modules/tsx/dist/cli.mjs",
      "src/cli.ts",
      "mcp-stdio",
      name,
      "--port",
      String(port),
    ],
  };
}
