// A claude-code agent's turn through the Agent SDK's query() (ADR 0068):
// the same worktree, session, prompt, agentbus and gate as the CLI runner,
// with the gate as an in-process PreToolUse callback and a budget per run.
import { type HookCallback, query } from "@anthropic-ai/claude-agent-sdk";
import { contextText } from "../../../core/agent/domain/model/agent-code.ts";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { AgentFolderReader } from "../../../core/agent/ports/out/agent-folder.reader.ts";
import type { CommitTurnPort } from "../../../core/engine/commit-turn/commit-turn.port.ts";
import { DecideToolUseCommand } from "../../../core/engine/decide-tool-use/decide-tool-use.command.ts";
import type { DecideToolUsePort } from "../../../core/engine/decide-tool-use/decide-tool-use.port.ts";
import type { OpenTurnRegistry } from "../../../core/engine/open-turn.registry.ts";
import type { OpenTurn } from "../../../core/engine/open-turn.ts";
import type { ReleaseTurnPort } from "../../../core/engine/release-turn/release-turn.port.ts";
import { whenFree } from "../../../core/engine/when-free.ts";
import type { Message } from "../../../core/message/domain/model/message.ts";
import type { MessageQueue } from "../../../core/message/ports/out/message.queue.ts";
import type { Clock } from "../../../core/shared/clock.ts";
import type { EventPublisher } from "../../../core/shared/event.publisher.ts";
import type { UnitOfWork } from "../../../core/shared/unit-of-work.ts";
import { ownBudgetLeft } from "../../../core/task/domain/model/task-budget.ts";
import { withNote } from "../../../core/task/domain/model/task-timeout.ts";
import type { ChargeTaskPort } from "../../../core/task/ports/in/charge-task.port.ts";
import type { TaskRepository } from "../../../core/task/ports/out/task.repository.ts";
import type { TurnResult } from "../../../core/turn/domain/model/turn.ts";
import type { TurnMetrics } from "../../../core/turn/domain/model/turn-metrics.ts";
import type { AgentRunner } from "../../../core/turn/ports/out/agent.runner.ts";
import type { SessionRepository } from "../../../core/turn/ports/out/session.repository.ts";
import { isToolless, withTurnContext } from "../../../features/context.ts";
import { DEFAULT_TIMEOUT_MS } from "../headless/default-timeout.ts";
import { errorMessage } from "../headless/error-message.ts";
import { promptHashOf } from "../headless/prompt-hash.ts";
import { resumeNoteFor } from "../headless/resume-note.ts";
import {
  clearSession,
  commitOpenTurn,
  failTurn,
  releaseOpenTurn,
} from "../headless/turn-end.ts";
import { turnWorkdir } from "../headless/workdir.ts";
import { claudeEnv, claudePrompt, claudeSystemPrompt } from "./args.ts";
import { toPreToolUseReply } from "./pre-tool-use.mapper.ts";
import { budgetNote, softBudget, WRAP_UP_PROMPT } from "./sdk-budget.ts";
import { sdkOptions } from "./sdk-options.ts";
import { type SdkStop, sdkStop } from "./sdk-stop.ts";
import { parseMessage, REFUSED } from "./stream.ts";
import { type ClaudeResult, TurnStream } from "./turn-stream.ts";

export type QueryFn = typeof query;

export type ClaudeSdkSettings = {
  /** Port of the server that serves agentbus at `/mcp`. */
  port: number;
  worktreesDir: string;
  /** The `claude` executable the SDK starts; its bundled one by default. */
  bin?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  /** query() itself; tests pass a fake. */
  query?: QueryFn;
};

const MISSING_SESSION = "No conversation found with session ID";
/** The result subtype when maxBudgetUsd stopped the run. */
const BUDGET_SPENT = "error_max_budget_usd";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** What a turn is run with, read when it starts. */
type Prepared = {
  spec: AgentSpec;
  context: Awaited<ReturnType<typeof contextText>>;
  workdir: string;
};

/** One turn's runs of query(): the task's run and, maybe, its wrap-up. */
type SdkTurn = {
  spec: AgentSpec;
  open: OpenTurn;
  system: string;
  hook: HookCallback;
  stops: SdkStop;
  stream: TurnStream;
};

/**
 * Runs a `runner: claude-sdk` agent through query(). Tool
 * calls are decided in-process by the same code as `POST /gate`; agentbus
 * sends are held in the open turn and commit with it, as in the CLI runner.
 */
export class ClaudeSdkRunner implements AgentRunner {
  constructor(
    private readonly settings: ClaudeSdkSettings,
    private readonly messages: Pick<MessageQueue, "fail">,
    /** Whole, since the features' context of a turn reads it (ADR 0132). */
    private readonly tasks: TaskRepository,
    private readonly sessions: Pick<
      SessionRepository,
      "find" | "save" | "saveTotals" | "clear"
    >,
    private readonly unitOfWork: UnitOfWork,
    private readonly turns: OpenTurnRegistry,
    /** What the in-process PreToolUse hook asks. */
    private readonly decideToolUse: DecideToolUsePort,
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
    const stops = sdkStop(
      signal,
      this.settings.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
    // Before the message is failed or released, so a retry sees the cost.
    const charge = () =>
      whenFree(this.clock, "charge run", () => stream?.chargeFailed());
    try {
      const prepared = await this.prepare(message, agent);
      const { spec, workdir } = prepared;
      turn = this.turns.open({ agent, message, workdir });
      const run = this.start(turn, spec, stops);
      stream = run.stream;
      const session = this.sessions.find(spec.id, message.thread);
      const thrown = await this.converse(run, prepared, session);
      const metrics = run.stream.finish();
      const { result } = run.stream;
      if (!stops.reason() && thrown === undefined && result?.success) {
        await this.commit(run, result.text, metrics);
        return { status: "done", output: result.text };
      }
      await charge();
      return await this.notCommitted(run, session, thrown);
    } catch (err) {
      await charge();
      return await this.release(message, errorMessage(err), stops.timedOut());
    } finally {
      stops.dispose();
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

  private start(open: OpenTurn, spec: AgentSpec, stops: SdkStop): SdkTurn {
    const system = claudeSystemPrompt(spec, open.workdir);
    const stream = new TurnStream(
      open,
      {
        sessions: this.sessions,
        tasks: this.tasks,
        unitOfWork: this.unitOfWork,
        chargeTask: this.chargeTask,
        events: this.events,
      },
      promptHashOf(system),
      !isToolless(spec),
    );
    return { spec, open, system, hook: this.hook(open), stops, stream };
  }

  private hook(open: OpenTurn): HookCallback {
    return async (input) => {
      if (input.hook_event_name !== "PreToolUse") return {};
      const use = {
        tool: input.tool_name,
        input: isRecord(input.tool_input) ? input.tool_input : {},
        id: input.tool_use_id,
        ...(input.agent_id && { subagent: input.agent_id }),
      };
      const decided = await this.decideToolUse.execute(
        new DecideToolUseCommand(open, use, "sdk"),
      );
      return toPreToolUseReply(decided);
    };
  }

  /**
   * Runs the turn's prompt. A task's run stops at a soft limit, then gets the
   * rest of its budget to finish with what it has (ADR 0079). Returns what
   * query() threw, if it did.
   */
  private async converse(
    run: SdkTurn,
    { context }: Prepared,
    session: ReturnType<SessionRepository["find"]>,
  ): Promise<unknown> {
    const { spec, system, stops, stream } = run;
    const { message } = run.open;
    const changed =
      session !== null && session.promptHash !== promptHashOf(system);
    const budget = ownBudgetLeft(this.tasks.ofThread(message.thread));
    const prompt = claudePrompt(message, changed ? system : undefined, context);
    const soft = budget === undefined ? undefined : softBudget(budget);
    const thrown = await this.ask(
      run,
      withNote(
        resumeNoteFor(this.tasks, message),
        budget === undefined ? prompt : `${budgetNote(budget)}\n\n${prompt}`,
      ),
      session?.id ?? null,
      soft,
    );
    const resumed = this.sessions.find(spec.id, message.thread);
    if (
      budget !== undefined &&
      soft !== undefined &&
      !stops.reason() &&
      thrown === undefined &&
      stream.result?.reason === BUDGET_SPENT &&
      resumed
    ) {
      return this.ask(run, WRAP_UP_PROMPT, resumed.id, budget - soft);
    }
    return thrown;
  }

  /** One query(), its events followed by the turn's stream. */
  private async ask(
    { spec, open, system, hook, stops, stream }: SdkTurn,
    prompt: string,
    sessionId: string | null,
    maxBudgetUsd: number | undefined,
  ): Promise<unknown> {
    const { port, bin, env } = this.settings;
    const run = (this.settings.query ?? query)({
      prompt,
      options: sdkOptions({
        spec,
        system,
        session: sessionId,
        port,
        turn: open,
        hook,
        abortController: stops.abortController,
        env: claudeEnv(env ?? process.env, open.token),
        ...(bin && { bin }),
        ...(maxBudgetUsd !== undefined && { maxBudgetUsd }),
      }),
    });
    try {
      for await (const msg of run) {
        const event = parseMessage(msg);
        if (event) stream.handle(event, stops.stop);
        if (stops.reason()) break;
      }
    } catch (e) {
      return e;
    }
    return undefined;
  }

  private async commit(
    { spec, open, stream }: SdkTurn,
    output: string,
    metrics: TurnMetrics,
  ): Promise<void> {
    await commitOpenTurn(this.commitTurn, this.clock, open, {
      agent: spec.id,
      output,
      metrics,
      chargedUsd: stream.chargedUsd,
    });
    await whenFree(this.clock, "save session", () => stream.saveTotals());
  }

  /** Ends a run that did not succeed: failed for good, else released. */
  private async notCommitted(
    { spec, open, stops, stream }: SdkTurn,
    session: ReturnType<SessionRepository["find"]>,
    thrown: unknown,
  ): Promise<TurnResult> {
    const { message } = open;
    const { result } = stream;
    const error = failure(stops.reason(), thrown, result);
    if (result?.reason === BUDGET_SPENT || result?.reason === REFUSED) {
      // Retrying would spend more of a budget that is gone, or be refused again.
      return failTurn(this.messages, this.clock, message.id, error);
    }
    if (session && error.includes(MISSING_SESSION)) {
      const { sessions, clock } = this;
      await clearSession(sessions, clock, spec.id, message.thread);
    }
    return this.release(message, error, stops.timedOut());
  }

  private release(
    message: Message,
    error: string,
    timedOut: boolean,
  ): Promise<TurnResult> {
    const { releaseTurn, clock } = this;
    return releaseOpenTurn(releaseTurn, clock, message, error, timedOut);
  }
}

/** Why a run did not commit. */
function failure(
  stopped: string | undefined,
  thrown: unknown,
  result: ClaudeResult | undefined,
): string {
  if (stopped) return stopped;
  if (thrown !== undefined) return errorMessage(thrown);
  if (result && !result.success) {
    return (
      result.errors.join("; ") ||
      result.text ||
      (result.reason && `claude stopped: ${result.reason}`) ||
      "claude reported an error"
    );
  }
  return "claude ended without a result";
}
