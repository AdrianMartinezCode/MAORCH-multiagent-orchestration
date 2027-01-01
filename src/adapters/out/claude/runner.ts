import { contextText } from "../../../core/agent/domain/model/agent-code.ts";
import type { AgentFolderReader } from "../../../core/agent/ports/out/agent-folder.reader.ts";
import type { CommitTurnPort } from "../../../core/engine/commit-turn/commit-turn.port.ts";
import type { OpenTurnRegistry } from "../../../core/engine/open-turn.registry.ts";
import type { OpenTurn } from "../../../core/engine/open-turn.ts";
import type { ReleaseTurnPort } from "../../../core/engine/release-turn/release-turn.port.ts";
import type {
  CommitRepositories,
  FeatureToolRepositories,
} from "../../../core/engine/tool-call/tool-call-context.ts";
import { whenFree } from "../../../core/engine/when-free.ts";
import type { Message } from "../../../core/message/domain/model/message.ts";
import type { MessageQueue } from "../../../core/message/ports/out/message.queue.ts";
import type { ThreadReader } from "../../../core/message/ports/out/thread.reader.ts";
import type { EventPublisher } from "../../../core/shared/event.publisher.ts";
import { withNote } from "../../../core/task/domain/model/task-timeout.ts";
import type { ChargeTaskPort } from "../../../core/task/ports/in/charge-task.port.ts";
import type { TurnResult } from "../../../core/turn/domain/model/turn.ts";
import type { TurnMetrics } from "../../../core/turn/domain/model/turn-metrics.ts";
import type { AgentRunner } from "../../../core/turn/ports/out/agent.runner.ts";
import { withTurnContext } from "../../../features/context.ts";
import type { Repositories } from "../../../ports/store/store.ts";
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
import { systemClock } from "../system/clock.ts";
import {
  claudeArgs,
  claudeEnv,
  claudePrompt,
  claudeSystemPrompt,
} from "./args.ts";
import { parseLine, REFUSED } from "./stream.ts";
import { type ClaudeResult, TurnStream } from "./turn-stream.ts";

const MISSING_SESSION = "No conversation found with session ID";

/** What the Claude runners read and write: sessions, the turn's commit, task state and the thread's counts. */
export type ClaudeStore = CommitRepositories &
  FeatureToolRepositories &
  Pick<Repositories, "sessions"> &
  Pick<MessageQueue, "release" | "history"> &
  Pick<ThreadReader, "threadTurns" | "threadTainted">;

export type ClaudeRunnerDeps = {
  store: ClaudeStore;
  /** What ends a turn, and what a failed run charges. */
  tasks: {
    commitTurn: CommitTurnPort;
    releaseTurn: ReleaseTurnPort;
    chargeTask: ChargeTaskPort;
  };
  turns: OpenTurnRegistry;
  /** Port of the server that serves `/gate` and `/mcp`. */
  port: number;
  /** Where agent worktrees live, e.g. `data/worktrees`. */
  worktreesDir: string;
  events?: EventPublisher;
  /** Path of the `claude` binary; tests pass a fake. */
  bin?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  /** How often the `claude` process is sampled for memory and CPU (ADR 0053). */
  sampleMs?: number;
};

/**
 * Runs a `runner: claude-cli` agent's turn as one headless `claude -p` in the
 * agent's worktree (ADR 0008, 0024–0026). Tool calls reach `/gate` through the
 * hook; sends reach `/mcp` and are held in the open turn until the run ends
 * with a successful result, then commit like a native turn.
 */
export class ClaudeCodeRunner implements AgentRunner {
  constructor(private readonly deps: ClaudeRunnerDeps) {}

  async deliver(
    message: Message,
    agent: AgentFolderReader,
    signal?: AbortSignal,
  ): Promise<TurnResult> {
    let turn: OpenTurn | undefined;
    let events: TurnStream | undefined;
    // Before the message is failed or released, so a retry sees the cost.
    const charge = () =>
      whenFree(systemClock, "charge run", () => events?.chargeFailed());
    try {
      // agent.ts too: its context hook (ADR 0084); a broken one fails the turn.
      const loaded = await agent.loadWithCode();
      const { code } = loaded;
      // The features' context for this turn, such as its project notes (ADR 0132).
      const spec = withTurnContext(
        loaded.spec,
        this.deps.store,
        message.thread,
        agent.memoryRoot,
        agent.pluginAgentsOf,
      );
      const context = await contextText(code, spec, message);
      // Per thread for instantiated agents (ADR 0051) and tasks naming a repo (ADR 0073).
      const workdir = turnWorkdir(
        this.deps.store,
        spec,
        message.thread,
        this.deps.worktreesDir,
      );
      turn = this.deps.turns.open({ agent, message, workdir });
      const system = claudeSystemPrompt(spec, workdir);
      const promptHash = promptHashOf(system);
      const session = this.deps.store.sessions.find(spec.id, message.thread);
      const changed = session !== null && session.promptHash !== promptHash;
      const { exit, result, metrics, stream } = await this.run(turn, {
        args: claudeArgs({
          spec,
          system,
          port: this.deps.port,
          session: session?.id ?? null,
        }),
        input: withNote(
          resumeNoteFor(this.deps.store.tasks, message),
          claudePrompt(message, changed ? system : undefined, context),
        ),
        promptHash,
        ...(signal && { signal }),
      });
      events = stream;

      if (exit.code === 0 && !exit.stopped && !exit.error && result?.success) {
        await commitOpenTurn(this.deps.tasks.commitTurn, systemClock, turn, {
          agent: spec.id,
          output: result.text,
          metrics,
          chargedUsd: stream.chargedUsd,
        });
        await whenFree(systemClock, "save session", () => stream.saveTotals());
        return { status: "done", output: result.text };
      }
      await charge();
      const error = failure(exit, result);
      if (!exit.stopped && result?.reason === REFUSED) {
        // Retrying would only be refused again (ADR 0178).
        return await failTurn(this.deps.store, systemClock, message.id, error);
      }
      if (session && error.includes(MISSING_SESSION)) {
        // The transcript is gone; the retry starts a new session.
        const { sessions } = this.deps.store;
        await clearSession(sessions, systemClock, spec.id, message.thread);
      }
      return await this.release(message, error, exit.timedOut);
    } catch (err) {
      await charge();
      return await this.release(message, errorMessage(err));
    } finally {
      // Drops held sends of a turn that did not commit; the token stops working.
      if (turn) this.deps.turns.close(turn.token);
    }
  }

  private async run(
    turn: OpenTurn,
    opts: {
      args: string[];
      input: string;
      promptHash: string;
      signal?: AbortSignal;
    },
  ): Promise<{
    exit: ProcessExit;
    result: ClaudeResult | undefined;
    metrics: TurnMetrics;
    stream: TurnStream;
  }> {
    const stream = new TurnStream(turn, this.deps, opts.promptHash);
    let stopSampling = () => {};
    const exit = await runProcess({
      bin: this.deps.bin ?? "claude",
      args: opts.args,
      cwd: turn.workdir,
      env: claudeEnv(this.deps.env ?? process.env, turn.token),
      input: opts.input,
      timeoutMs: this.deps.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      ...(opts.signal && { signal: opts.signal }),
      onSpawn: (pid) => {
        stopSampling = sampleProcess(pid, this.deps.sampleMs ?? 2000, (s) =>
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

  private release(
    message: Message,
    error: string,
    timedOut?: boolean,
  ): Promise<TurnResult> {
    const { releaseTurn } = this.deps.tasks;
    return releaseOpenTurn(releaseTurn, systemClock, message, error, timedOut);
  }
}

/** Why a run did not commit, in the most useful words available. */
export function failure(
  exit: ProcessExit,
  result: ClaudeResult | undefined,
): string {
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
