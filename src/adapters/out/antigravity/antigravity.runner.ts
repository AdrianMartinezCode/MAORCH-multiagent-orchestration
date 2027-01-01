import { lstatSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { contextText } from "../../../core/agent/domain/model/agent-code.ts";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { AgentFolderReader } from "../../../core/agent/ports/out/agent-folder.reader.ts";
import type { CommitTurnPort } from "../../../core/engine/commit-turn/commit-turn.port.ts";
import type { OpenTurnRegistry } from "../../../core/engine/open-turn.registry.ts";
import type { OpenTurn } from "../../../core/engine/open-turn.ts";
import type { ReleaseTurnPort } from "../../../core/engine/release-turn/release-turn.port.ts";
import type { Message } from "../../../core/message/domain/model/message.ts";
import type { MessageQueue } from "../../../core/message/ports/out/message.queue.ts";
import type { Clock } from "../../../core/shared/clock.ts";
import type { EventPublisher } from "../../../core/shared/event.publisher.ts";
import { withNote } from "../../../core/task/domain/model/task-timeout.ts";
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
  antigravityArgs,
  antigravityEnv,
  antigravityInput,
  antigravityPrompt,
  antigravitySystemPrompt,
} from "./args.ts";
import { diagnose } from "./diagnose.ts";
import { type RunFiles, removeRunFiles, writeRunFiles } from "./run-files.ts";
import { parseLine } from "./stream.ts";
import { AgyTurnStream } from "./turn-stream.ts";

const DEFAULT_TOOL_WAIT_MS = 35_000;
/** Over agy's own limit on the hook. */
const PREFLIGHT_TIMEOUT_MS = 30_000;
/** A tool name the gate does not know, so it must deny it. */
const PREFLIGHT_TOOL = "agentbus_preflight";

export type AntigravitySettings = {
  /** Port of the server that serves `/gate/antigravity` and `/mcp`. */
  port: number;
  /** Where agent worktrees live. */
  worktreesDir: string;
  /** Path of the `agy` binary; tests pass a fake. */
  bin?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  /** How often the `agy` process is sampled for memory and CPU (ADR 0053). */
  sampleMs?: number;
  /** The home folder whose `.gemini` agy reads. */
  home?: string;
  toolWaitMs?: number;
};

/** What a turn is run with, read when it starts. */
type Prepared = {
  spec: AgentSpec;
  context: Awaited<ReturnType<typeof contextText>>;
  workdir: string;
};

/** What one run was given and how it ended. */
type AgyRun = {
  bin: string;
  session: ReturnType<SessionRepository["find"]>;
  exit: ProcessExit;
  metrics: TurnMetrics;
  stream: AgyTurnStream;
};

/**
 * A config file agy would load beside ours. Its hook runs too, and can let a
 * command run when ours crashes. Only existence is tested; a link counts.
 */
function foreignConfig(workdir: string, home: string): string | undefined {
  return [
    join(workdir, ".agents", "hooks.json"),
    join(workdir, ".agents", "plugins"),
    join(workdir, ".agents", "mcp_config.json"),
    join(home, ".gemini", "config", "hooks.json"),
  ].find((path) => lstatSync(path, { throwIfNoEntry: false }) !== undefined);
}

/**
 * Runs a `runner: antigravity-cli` agent's turn as one headless `agy --print=`
 * in the agent's worktree, with the same contract as `ClaudeCliRunner`. It
 * fails closed: a turn whose tool calls the gate did not all allow is stopped,
 * commits nothing and is not retried.
 */
export class AntigravityRunner implements AgentRunner {
  constructor(
    private readonly settings: AntigravitySettings,
    private readonly messages: Pick<MessageQueue, "fail" | "get">,
    /** Whole, since the features' context of a turn reads it (ADR 0132). */
    private readonly tasks: TaskRepository,
    private readonly sessions: Pick<
      SessionRepository,
      "find" | "save" | "clear"
    >,
    private readonly turns: OpenTurnRegistry,
    private readonly commitTurn: CommitTurnPort,
    private readonly releaseTurn: ReleaseTurnPort,
    private readonly clock: Clock,
    private readonly events?: EventPublisher,
  ) {}

  async deliver(
    message: Message,
    agent: AgentFolderReader,
    signal?: AbortSignal,
  ): Promise<TurnResult> {
    let turn: OpenTurn | undefined;
    let runDir: string | undefined;
    try {
      const prepared = await this.prepare(message, agent);
      const { spec, workdir } = prepared;
      const refusal = this.refusal(workdir);
      if (refusal) return await this.fail(message, refusal);

      turn = this.turns.open({ agent, message, workdir });
      const files = writeRunFiles({
        port: this.settings.port,
        token: turn.token,
      });
      runDir = files.dir;
      await this.preflight(turn, files, signal);

      const run = await this.run(turn, prepared, files, signal);
      if (run.stream.violation) {
        return await this.fail(message, run.stream.violation);
      }
      return await this.settle(turn, spec, run, signal);
    } catch (err) {
      return await this.release(message, errorMessage(err));
    } finally {
      // Drops held sends of a turn that did not commit; the token stops working.
      if (turn) this.turns.close(turn.token);
      // It holds the token.
      if (runDir) removeRunFiles(runDir);
    }
  }

  private async prepare(
    message: Message,
    agent: AgentFolderReader,
  ): Promise<Prepared> {
    const loaded = await agent.loadWithCode();
    const spec = withTurnContext(
      loaded.spec,
      { tasks: this.tasks },
      message.thread,
      agent.memoryRoot,
      agent.pluginAgentsOf,
    );
    const context = await contextText(loaded.code, spec, message);
    const workdir = turnWorkdir(
      this.tasks,
      spec,
      message.thread,
      this.settings.worktreesDir,
    );
    return { spec, context, workdir };
  }

  /** Why agy must not start in `workdir`, if it must not. */
  private refusal(workdir: string): string | undefined {
    const env = this.settings.env ?? process.env;
    const home = this.settings.home ?? env.HOME ?? homedir();
    const foreign = foreignConfig(workdir, home);
    return foreign && `refusing to start agy: ${foreign} exists`;
  }

  /** The prompt, with the instructions on a new or changed conversation. */
  private input(
    message: Message,
    { context }: Prepared,
    system: string,
    session: ReturnType<SessionRepository["find"]>,
  ): string {
    const changed =
      session !== null && session.promptHash !== promptHashOf(system);
    const prompt = antigravityPrompt(
      message,
      !session || changed ? { system, changed } : undefined,
      context,
    );
    return antigravityInput(
      withNote(resumeNoteFor(this.tasks, message), prompt),
    );
  }

  private follow(
    turn: OpenTurn,
    spec: AgentSpec,
    files: RunFiles,
    promptHash: string,
  ): AgyTurnStream {
    return new AgyTurnStream(
      turn,
      { sessions: this.sessions, events: this.events },
      {
        files,
        promptHash,
        model: spec.model,
        toolWaitMs: this.settings.toolWaitMs ?? DEFAULT_TOOL_WAIT_MS,
      },
    );
  }

  private async run(
    turn: OpenTurn,
    prepared: Prepared,
    files: RunFiles,
    signal: AbortSignal | undefined,
  ): Promise<AgyRun> {
    const { spec, workdir } = prepared;
    const { message } = turn;
    const { timeoutMs, sampleMs } = this.settings;
    const system = antigravitySystemPrompt(spec, workdir);
    const session = this.sessions.find(spec.id, message.thread);
    const stream = this.follow(turn, spec, files, promptHashOf(system));
    let stopSampling = () => {};
    const bin = this.settings.bin ?? "agy";
    const exit = await runProcess({
      bin,
      args: antigravityArgs({
        spec,
        dir: files.dir,
        session: session?.id ?? null,
      }),
      cwd: workdir,
      env: antigravityEnv(this.settings.env ?? process.env, turn.token),
      input: this.input(message, prepared, system, session),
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
    return { bin, session, exit, metrics: stream.finish(), stream };
  }

  /** Commits a successful run; else fails it for good or releases it. */
  private async settle(
    turn: OpenTurn,
    spec: AgentSpec,
    run: AgyRun,
    signal: AbortSignal | undefined,
  ): Promise<TurnResult> {
    const { exit, metrics, stream } = run;
    const { result } = stream;
    let error = failure(exit, result);
    if (error === undefined && result) {
      const held =
        turn.outgoing.length + turn.questions.length + turn.taskOps.length;
      // agy reports a refused tool turn as an empty success.
      if (result.response.trim() || (held && !exit.stderr)) {
        await commitOpenTurn(this.commitTurn, this.clock, turn, {
          agent: spec.id,
          output: result.response,
          metrics,
        });
        return { status: "done", output: result.response };
      }
      error = `agy returned an empty response${tail(exit)}`;
    }
    return this.giveUp(turn, spec, run, error ?? "agy failed", signal);
  }

  /** Ends a run that cannot commit: failed for good, else released. */
  private async giveUp(
    { message, workdir }: OpenTurn,
    spec: AgentSpec,
    { bin, session, exit, stream }: AgyRun,
    error: string,
    signal: AbortSignal | undefined,
  ): Promise<TurnResult> {
    const permanent = await diagnose({
      bin,
      cwd: workdir,
      env: this.settings.env ?? process.env,
      exit,
      result: stream.result,
      sawInit: stream.sawInit,
      error,
      ...(signal && { signal }),
    });
    if (permanent) return this.fail(message, permanent);
    if (session && !stream.sawInit && !signal?.aborted) {
      // The conversation may be gone; the retry starts a new one.
      const { sessions, clock } = this;
      await clearSession(sessions, clock, spec.id, message.thread);
    }
    return this.release(message, error, exit.timedOut);
  }

  /**
   * Runs the hook as agy will, on a call that must be denied. A hook that
   * cannot reach us denies too, so the server must also have seen the call.
   * Throws otherwise, before agy starts.
   */
  private async preflight(
    turn: OpenTurn,
    files: RunFiles,
    signal: AbortSignal | undefined,
  ): Promise<void> {
    let out = "";
    const exit = await runProcess({
      bin: "sh",
      args: ["-c", files.command],
      cwd: turn.workdir,
      env: antigravityEnv(this.settings.env ?? process.env, turn.token),
      input: JSON.stringify({
        toolCall: { id: "preflight", name: PREFLIGHT_TOOL, args: {} },
        cwd: turn.workdir,
      }),
      timeoutMs: PREFLIGHT_TIMEOUT_MS,
      ...(signal && { signal }),
      onLine: (line) => {
        out += line;
      },
    });
    // Not one of the stream's calls: the ledger starts empty.
    const seen = turn.hookCalls.splice(0);
    const denied =
      exit.code === 0 &&
      !exit.stopped &&
      !exit.error &&
      (JSON.parse(out) as { decision?: unknown }).decision === "deny" &&
      seen.length === 1 &&
      seen[0]?.tool === PREFLIGHT_TOOL &&
      seen[0]?.decision === "deny";
    if (!denied) {
      throw new Error(
        `the gate hook preflight failed: ${exit.stopped ?? exit.error ?? (out || exit.stderr)}`,
      );
    }
  }

  /** For good: a retry would meet the same, or repeat what was not allowed. */
  private async fail(message: Message, error: string): Promise<TurnResult> {
    // Cancelled while running (ADR 0058) stays cancelled.
    if (this.messages.get(message.id)?.status !== "claimed") {
      return this.release(message, error);
    }
    return failTurn(this.messages, this.clock, message.id, error);
  }

  private release(
    message: Message,
    error: string,
    timedOut?: boolean,
  ): Promise<TurnResult> {
    const { releaseTurn, clock } = this;
    return releaseOpenTurn(releaseTurn, clock, message, error, timedOut);
  }
}

const tail = (exit: ProcessExit) =>
  exit.stderr ? `: ${exit.stderr.split("\n").at(-1)}` : "";

/** Why a run cannot commit; undefined for a successful one. */
function failure(
  exit: ProcessExit,
  result: AgyTurnStream["result"],
): string | undefined {
  if (exit.stopped) return exit.stopped;
  if (exit.error) return exit.error;
  if (result && !result.success) {
    return result.error || result.response || `agy reported ${result.status}`;
  }
  if (!result) {
    return `agy ended without a result (exit ${exit.code})${tail(exit)}`;
  }
  if (exit.code !== 0) return `agy exited with code ${exit.code}${tail(exit)}`;
  return undefined;
}
