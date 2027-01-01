import { contextText } from "../../../core/agent/domain/model/agent-code.ts";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { AgentFolderReader } from "../../../core/agent/ports/out/agent-folder.reader.ts";
import type { CommitTurnPort } from "../../../core/engine/commit-turn/commit-turn.port.ts";
import type { OpenTurnRegistry } from "../../../core/engine/open-turn.registry.ts";
import type { OpenTurn } from "../../../core/engine/open-turn.ts";
import type { ReleaseTurnPort } from "../../../core/engine/release-turn/release-turn.port.ts";
import { whenFree } from "../../../core/engine/when-free.ts";
import type { Message } from "../../../core/message/domain/model/message.ts";
import type { MessageQueue } from "../../../core/message/ports/out/message.queue.ts";
import type { Clock } from "../../../core/shared/clock.ts";
import type { EventPublisher } from "../../../core/shared/event.publisher.ts";
import type { UnitOfWork } from "../../../core/shared/unit-of-work.ts";
import { withNote } from "../../../core/task/domain/model/task-timeout.ts";
import type { ChargeTaskPort } from "../../../core/task/ports/in/charge-task.port.ts";
import type { TaskRepository } from "../../../core/task/ports/out/task.repository.ts";
import type { TurnResult } from "../../../core/turn/domain/model/turn.ts";
import type { TurnMetrics } from "../../../core/turn/domain/model/turn-metrics.ts";
import type { AgentRunner } from "../../../core/turn/ports/out/agent.runner.ts";
import type { SessionRepository } from "../../../core/turn/ports/out/session.repository.ts";
import { withTurnContext } from "../../../features/context.ts";
import { DEFAULT_TIMEOUT_MS } from "../headless/default-timeout.ts";
import { errorMessage } from "../headless/error-message.ts";
import { type ProcessExit, runProcess } from "../headless/process.ts";
import { promptHashOf } from "../headless/prompt-hash.ts";
import { resumeNoteFor } from "../headless/resume-note.ts";
import { sampleProcess } from "../headless/sample.ts";
import {
  clearSession,
  commitOpenTurn,
  failTurn,
  releaseOpenTurn,
} from "../headless/turn-end.ts";
import { turnWorkdir } from "../headless/workdir.ts";
import {
  claudeArgs,
  claudeEnv,
  claudePrompt,
  claudeSystemPrompt,
} from "./args.ts";
import { parseLine, REFUSED } from "./stream.ts";
import { type ClaudeResult, TurnStream } from "./turn-stream.ts";

const MISSING_SESSION = "No conversation found with session ID";

export type ClaudeCliSettings = {
  /** Port of the server that serves `/gate` and `/mcp`. */
  port: number;
  /** Where agent worktrees live, e.g. `data/worktrees`. */
  worktreesDir: string;
  /** Path of the `claude` binary; tests pass a fake. */
  bin?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  /** How often the `claude` process is sampled for memory and CPU (ADR 0053). */
  sampleMs?: number;
};

/** What one run was given and how it ended. */
type CliRun = {
  exit: ProcessExit;
  result: ClaudeResult | undefined;
  metrics: TurnMetrics;
  stream: TurnStream;
};

/** What a turn is run with, read when it starts. */
type Prepared = {
  spec: AgentSpec;
  context: Awaited<ReturnType<typeof contextText>>;
  workdir: string;
};

/**
 * Runs a `runner: claude-cli` agent's turn as one headless `claude -p` in the
 * agent's worktree (ADR 0008, 0024–0026). Tool calls reach `/gate` through the
 * hook; sends reach `/mcp` and are held in the open turn until the run ends
 * with a successful result, then commit like a native turn.
 */
export class ClaudeCliRunner implements AgentRunner {
  constructor(
    private readonly settings: ClaudeCliSettings,
    private readonly messages: Pick<MessageQueue, "fail">,
    /** Whole, since the features' context of a turn reads it (ADR 0132). */
    private readonly tasks: TaskRepository,
    private readonly sessions: Pick<
      SessionRepository,
      "find" | "save" | "saveTotals" | "clear"
    >,
    private readonly unitOfWork: UnitOfWork,
    private readonly turns: OpenTurnRegistry,
    private readonly commitTurn: CommitTurnPort,
    private readonly releaseTurn: ReleaseTurnPort,
    private readonly chargeTask: ChargeTaskPort,
    private readonly clock: Clock,
    private readonly events?: EventPublisher,
  ) {}

  async deliver(
    message: Message,
    agent: AgentFolderReader,
    signal?: AbortSignal,
  ): Promise<TurnResult> {
    let turn: OpenTurn | undefined;
    let stream: TurnStream | undefined;
    // Before the message is failed or released, so a retry sees the cost.
    const charge = () =>
      whenFree(this.clock, "charge run", () => stream?.chargeFailed());
    try {
      const prepared = await this.prepare(message, agent);
      const { spec, workdir } = prepared;
      turn = this.turns.open({ agent, message, workdir });
      const session = this.sessions.find(spec.id, message.thread);
      const run = await this.run(turn, prepared, session, signal);
      stream = run.stream;
      const { exit, result } = run;
      if (exit.code === 0 && !exit.stopped && !exit.error && result?.success) {
        await this.commit(turn, spec, result.text, run);
        return { status: "done", output: result.text };
      }
      await charge();
      return await this.notCommitted(message, spec, session, run);
    } catch (err) {
      await charge();
      return await this.release(message, errorMessage(err));
    } finally {
      // Drops held sends of a turn that did not commit; the token stops working.
      if (turn) this.turns.close(turn.token);
    }
  }

  private async prepare(
    message: Message,
    agent: AgentFolderReader,
  ): Promise<Prepared> {
    // agent.ts too: its context hook (ADR 0084); a broken one fails the turn.
    const loaded = await agent.loadWithCode();
    // The features' context for this turn, such as its project notes (ADR 0132).
    const spec = withTurnContext(
      loaded.spec,
      { tasks: this.tasks },
      message.thread,
      agent.memoryRoot,
      agent.pluginAgentsOf,
    );
    const context = await contextText(loaded.code, spec, message);
    // Per thread for instantiated agents (ADR 0051) and tasks naming a repo (ADR 0073).
    const workdir = turnWorkdir(
      this.tasks,
      spec,
      message.thread,
      this.settings.worktreesDir,
    );
    return { spec, context, workdir };
  }

  private async run(
    turn: OpenTurn,
    { spec, context }: Prepared,
    session: ReturnType<SessionRepository["find"]>,
    signal: AbortSignal | undefined,
  ): Promise<CliRun> {
    const { port, bin, env, timeoutMs, sampleMs } = this.settings;
    const system = claudeSystemPrompt(spec, turn.workdir);
    const promptHash = promptHashOf(system);
    const changed = session !== null && session.promptHash !== promptHash;
    const input = this.input(
      turn.message,
      changed ? system : undefined,
      context,
    );
    const args = claudeArgs({
      spec,
      system,
      port,
      session: session?.id ?? null,
    });
    const stream = this.follow(turn, promptHash);
    let stopSampling = () => {};
    const exit = await runProcess({
      bin: bin ?? "claude",
      args,
      cwd: turn.workdir,
      env: claudeEnv(env ?? process.env, turn.token),
      input,
      timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
      ...(signal && { signal }),
      onSpawn: (pid) => {
        stopSampling = sampleProcess(pid, sampleMs ?? 2000, (s) =>
          stream.sample(s.rssBytes, s.cpuSeconds),
        );
      },
      onLine: (line, stop) => {
        const event = parseLine(line);
        if (event) stream.handle(event, stop);
      },
    });
    stopSampling();
    return { exit, result: stream.result, metrics: stream.finish(), stream };
  }

  /** The prompt, with the system prompt again when it changed. */
  private input(
    message: Message,
    changed: string | undefined,
    context: Prepared["context"],
  ): string {
    return withNote(
      resumeNoteFor(this.tasks, message),
      claudePrompt(message, changed, context),
    );
  }

  private follow(turn: OpenTurn, promptHash: string): TurnStream {
    return new TurnStream(
      turn,
      {
        sessions: this.sessions,
        tasks: this.tasks,
        unitOfWork: this.unitOfWork,
        chargeTask: this.chargeTask,
        events: this.events,
      },
      promptHash,
    );
  }

  private async commit(
    turn: OpenTurn,
    spec: AgentSpec,
    output: string,
    { metrics, stream }: CliRun,
  ): Promise<void> {
    await commitOpenTurn(this.commitTurn, this.clock, turn, {
      agent: spec.id,
      output,
      metrics,
      chargedUsd: stream.chargedUsd,
    });
    await whenFree(this.clock, "save session", () => stream.saveTotals());
  }

  /** Ends a run that did not succeed: refused for good, else released. */
  private async notCommitted(
    message: Message,
    spec: AgentSpec,
    session: ReturnType<SessionRepository["find"]>,
    { exit, result }: CliRun,
  ): Promise<TurnResult> {
    const error = failure(exit, result);
    if (!exit.stopped && result?.reason === REFUSED) {
      // Retrying would only be refused again (ADR 0178).
      return failTurn(this.messages, this.clock, message.id, error);
    }
    if (session && error.includes(MISSING_SESSION)) {
      // The transcript is gone; the retry starts a new session.
      await clearSession(this.sessions, this.clock, spec.id, message.thread);
    }
    return this.release(message, error, exit.timedOut);
  }

  /** Cancelled while running (ADR 0058), or back to the queue. */
  private release(
    message: Message,
    error: string,
    timedOut?: boolean,
  ): Promise<TurnResult> {
    const { releaseTurn, clock } = this;
    return releaseOpenTurn(releaseTurn, clock, message, error, timedOut);
  }
}

/** Why a run did not commit, in the most useful words available. */
function failure(exit: ProcessExit, result: ClaudeResult | undefined): string {
  if (exit.stopped) return exit.stopped;
  if (exit.error) return exit.error;
  if (result && !result.success) {
    return (
      result.errors.join("; ") || result.text || "claude reported an error"
    );
  }
  const tail = exit.stderr ? `: ${exit.stderr.split("\n").at(-1)}` : "";
  return result
    ? `claude exited with code ${exit.code}${tail}`
    : `claude ended without a result (exit ${exit.code})${tail}`;
}
