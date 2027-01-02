// `runner: native`: our own loop over a model gateway. The turn's outgoing
// messages, audit rows, record and `complete` commit in one transaction at its
// end; a turn that fails commits nothing and is released.

import { withTurnBlocks, withTurnContext } from "../../../features/context.ts";
import type { TurnBlocks } from "../../../features/types.ts";
import { contextText } from "../../agent/domain/model/agent-code.ts";
import type { AgentSpec } from "../../agent/domain/model/agent-spec.ts";
import type { AgentFolderReader } from "../../agent/ports/out/agent-folder.reader.ts";
import type { CapabilityGateway } from "../../agent/ports/out/capability.gateway.ts";
import type { Message } from "../../message/domain/model/message.ts";
import type { GetThreadContextPort } from "../../message/ports/in/get-thread-context.port.ts";
import type { MessageQueue } from "../../message/ports/out/message.queue.ts";
import { GetThreadContextQuery } from "../../message/queries/get-thread-context/get-thread-context.query.ts";
import type {
  ChatMessage,
  ModelRequest,
} from "../../model/domain/model/model-call.ts";
import type { ModelGateway } from "../../model/ports/out/model.gateway.ts";
import type { ModelGatewayFactory } from "../../model/ports/out/model-gateway.factory.ts";
import type { Clock } from "../../shared/clock.ts";
import type { EventPublisher } from "../../shared/event.publisher.ts";
import { ChargeTaskCommand } from "../../task/commands/charge-task/charge-task.command.ts";
import type { ChargeTaskPort } from "../../task/ports/in/charge-task.port.ts";
import type { TaskRepository } from "../../task/ports/out/task.repository.ts";
import { MetricsTracker } from "../../turn/domain/model/metrics-tracker.ts";
import type { ToolCall } from "../../turn/domain/model/tool-call.ts";
import type { TurnResult } from "../../turn/domain/model/turn.ts";
import type { ToolOfferReader } from "../../turn/ports/out/tool-offer.reader.ts";
import type { AgentRunner } from "../agent.runner.ts";
import { CommitTurnCommand } from "../commit-turn/commit-turn.command.ts";
import type { CommitTurnPort } from "../commit-turn/commit-turn.port.ts";
import { ReleaseTurnCommand } from "../release-turn/release-turn.command.ts";
import type { ReleaseTurnPort } from "../release-turn/release-turn.port.ts";
import {
  RunToolCallCommand,
  type ToolScope,
} from "../run-tool-call/run-tool-call.command.ts";
import type { RunToolCallPort } from "../run-tool-call/run-tool-call.port.ts";
import { type Effects, newEffects } from "../run-tool-call/turn-effects.ts";
import { turnToolSpecs } from "../tool-call/bus-tools.ts";
import { buildContext, HISTORY_LIMIT } from "../turn-context.ts";
import { whenFree } from "../when-free.ts";
import { collectReply, type Reply } from "./collect-reply.ts";

/** Model rounds per turn before the loop stops calling tools. */
export const MAX_TOOL_ROUNDS = 5;
/** The same with a capability such as a browser, where each step is a call (ADR 0100). */
export const MAX_CAPABILITY_TOOL_ROUNDS = 25;

/** A turn while it runs: what opening it read and what it has produced. */
type NativeTurn = {
  scope: ToolScope;
  model: ModelGateway;
  /** What each round sends; its messages grow with the turn. */
  request: Required<ModelRequest>;
  effects: Effects;
  tracker: MetricsTracker;
  maxRounds: number;
  /** The last route seen, so that only a change of route is a step. */
  lastRoute?: string;
};

export class NativeRunner implements AgentRunner {
  constructor(
    private readonly messages: Pick<MessageQueue, "history">,
    /** What the features' context of a turn reads (ADR 0132). */
    private readonly tasks: TaskRepository,
    private readonly models: ModelGatewayFactory,
    /** Starts capability servers and writes their prompt (ADR 0100). */
    private readonly capabilities: CapabilityGateway,
    private readonly getThreadContext: GetThreadContextPort,
    private readonly runToolCall: RunToolCallPort,
    /** Which tools this turn lists, as the chain refuses the rest. */
    private readonly toolOffers: ToolOfferReader,
    private readonly commitTurn: CommitTurnPort,
    private readonly releaseTurn: ReleaseTurnPort,
    private readonly chargeTask: ChargeTaskPort,
    /** Times the turn for its metrics. */
    private readonly clock: Clock,
    /** Live events for a UI; the turn works the same without them. */
    private readonly events?: EventPublisher,
    /** What a turn's prompt takes from stored state. */
    private readonly turnBlocks?: TurnBlocks,
  ) {}

  async deliver(
    message: Message,
    agent: AgentFolderReader,
    /** Aborted when the human cancels the thread (ADR 0058): no more rounds. */
    signal?: AbortSignal,
  ): Promise<TurnResult> {
    try {
      const turn = await this.open(message, agent);
      await this.runRounds(turn, signal);
      const output = await this.commit(turn, signal);
      return { status: "done", output };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return whenFree(this.clock, "release turn", () =>
        this.releaseTurn.execute(new ReleaseTurnCommand(message, error)),
      );
    }
  }

  private async open(
    trigger: Message,
    agent: AgentFolderReader,
  ): Promise<NativeTurn> {
    // Fresh read, with agent.ts: edits apply on this turn (ADR 0082).
    const loaded = await agent.loadWithCode();
    const featured = this.withFeatures(loaded.spec, agent, trigger);
    const modelName = featured.model;
    if (!modelName) throw new Error(`agent '${featured.id}' has no model`);
    const model = this.models.get(modelName);
    const { spec, context: prompted } = withTurnBlocks(
      featured,
      await contextText(loaded.code, featured, trigger),
      this.turnBlocks,
      trigger.thread,
      agent.memoryRoot,
    );
    const messages = this.prompt(spec, prompted, trigger);
    const effects = newEffects();
    const thread = this.getThreadContext.execute(
      new GetThreadContextQuery(trigger),
    );
    // What a router's rules look at (ADR 0062).
    const { from, body } = trigger;
    const context = { agent: spec.id, tags: spec.tags ?? [], from, body };
    // The agent's capability servers, open for this turn only (ADR 0100).
    const session = spec.capabilities
      ? await this.capabilities.open(spec)
      : undefined;
    const tools = [
      ...turnToolSpecs(spec, trigger.thread, this.toolOffers),
      ...(session?.specs ?? []),
    ];
    return {
      scope: {
        trigger,
        spec,
        agent,
        tools: loaded.tools,
        thread,
        ...(session && { capabilities: session }),
      },
      model,
      request: { model: modelName, messages, tools, context },
      effects,
      // Tokens, context and time (ADR 0053); a native turn has no process of its own.
      tracker: new MetricsTracker(() => this.clock.now(), model.contextWindow),
      maxRounds: session ? MAX_CAPABILITY_TOOL_ROUNDS : MAX_TOOL_ROUNDS,
    };
  }

  /** The features' context for this turn, such as its project notes (ADR 0132). */
  private withFeatures(
    spec: AgentSpec,
    agent: AgentFolderReader,
    trigger: Message,
  ): AgentSpec {
    return withTurnContext(
      spec,
      this.tasks,
      trigger.thread,
      agent.memoryRoot,
      agent.pluginAgentsOf,
    );
  }

  /** What the model reads first: the system prompt, the thread, the trigger. */
  private prompt(
    spec: AgentSpec,
    context: string,
    trigger: Message,
  ): ChatMessage[] {
    return buildContext(
      spec,
      this.messages.history(spec.id, trigger.thread, HISTORY_LIMIT),
      trigger,
      context,
      this.capabilities.prompt(spec),
    );
  }

  /** Runs rounds until the model stops calling tools or reaches the limit. */
  private async runRounds(
    turn: NativeTurn,
    signal: AbortSignal | undefined,
  ): Promise<void> {
    try {
      for (let round = 1; ; round++) {
        signal?.throwIfAborted();
        const reply = await this.ask(turn, round);
        this.record(turn, round, reply);
        if (reply.calls.length === 0) break;
        if (round > turn.maxRounds) {
          this.stop(turn, reply);
          break;
        }
        await this.runCalls(turn, reply);
      }
    } catch (err) {
      return await this.charge(turn, err);
    } finally {
      await turn.scope.capabilities?.close();
    }
  }

  /** One model call. */
  private ask(turn: NativeTurn, round: number): Promise<Reply> {
    this.events?.publish({
      type: "model_call",
      agent: turn.scope.spec.id,
      messageId: turn.scope.trigger.id,
      round,
    });
    return collectReply(turn.model.complete({ ...turn.request }));
  }

  /** Adds a reply's route, metrics, text and step to the turn. */
  private record(turn: NativeTurn, round: number, reply: Reply): void {
    const { text, calls, usage, route, served, attempts, costUsd } = reply;
    const { effects: fx, tracker } = turn;
    if (route && `${route.rule}>${route.target}` !== turn.lastRoute) {
      turn.lastRoute = `${route.rule}>${route.target}`;
      const { router, rule, target } = route;
      fx.steps.push({ kind: "route", router, rule, target });
    }
    if (served) tracker.served(served.name, served.contextWindow, costUsd);
    if (usage) {
      const { inputTokens: input, outputTokens: output } = usage;
      tracker.reply(
        `round ${round}`,
        { input, cacheRead: 0, cacheWrite: 0, output },
        true,
      );
      this.events?.publish({
        type: "turn_metrics",
        agent: turn.scope.spec.id,
        messageId: turn.scope.trigger.id,
        metrics: tracker.snapshot(),
      });
    }
    if (text) fx.texts.push(text);
    fx.steps.push({
      kind: "model_call",
      round,
      ...(text && { text }),
      ...(calls.length > 0 && { calls: calls.map((c) => c.name) }),
      ...(served && { model: served.name }),
      // Only a chain that had to fall back is worth showing.
      ...(attempts?.some((a) => a.outcome !== "ok") && { attempts }),
    });
  }

  /** The round limit: a note in the answer, or a failure when nothing was readable. */
  private stop(turn: NativeTurn, { text, calls }: Reply): void {
    const { effects: fx, maxRounds } = turn;
    // No readable call in the whole turn and nothing said: a failure,
    // not an answer.
    const unreadable = (c: ToolCall) => c.invalid !== undefined;
    if (!text && [...fx.toolCalls, ...calls].every(unreadable)) {
      throw new Error(
        `stopped after ${maxRounds} tool rounds: ${calls[0]?.invalid}`,
      );
    }
    fx.texts.push(`[stopped: more than ${maxRounds} tool rounds]`);
  }

  private async runCalls(
    turn: NativeTurn,
    { text, calls }: Reply,
  ): Promise<void> {
    const { messages } = turn.request;
    messages.push({ role: "assistant", content: text, toolCalls: calls });
    for (const call of calls) {
      const content = await this.runToolCall.execute(
        new RunToolCallCommand(call, turn.effects, turn.scope),
      );
      messages.push({ role: "tool", toolCallId: call.id, content });
    }
  }

  /** Commits everything the turn produced; returns its final text. */
  private async commit(
    turn: NativeTurn,
    signal: AbortSignal | undefined,
  ): Promise<string> {
    const { effects: fx, scope, tracker } = turn;
    const output = fx.texts.join("\n");
    if (signal?.aborted) await this.charge(turn, signal.reason);
    const commit = {
      trigger: scope.trigger,
      agent: scope.spec.id,
      output,
      toolCalls: fx.toolCalls,
      outgoing: fx.outgoing,
      audit: fx.audit,
      steps: fx.steps,
      metrics: tracker.snapshot(),
      questions: fx.questions,
      taskOps: fx.taskOps,
    };
    await whenFree(this.clock, "commit turn", () =>
      this.commitTurn.execute(new CommitTurnCommand(commit)),
    ).catch((err: unknown) => this.charge(turn, err));
    return output;
  }

  /** A run that does not commit still spent its model calls (ADR 0192). */
  private async charge(turn: NativeTurn, err: unknown): Promise<never> {
    const { thread } = turn.scope.trigger;
    await whenFree(this.clock, "charge run", () =>
      this.chargeTask.execute(
        new ChargeTaskCommand(thread, turn.tracker.snapshot().costUsd),
      ),
    );
    throw err;
  }
}
