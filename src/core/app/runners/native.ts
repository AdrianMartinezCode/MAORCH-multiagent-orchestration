import { withTurnContext } from "../../../features/context.ts";
import { contextText } from "../../agent/domain/model/agent-code.ts";
import type { AgentFolderReader } from "../../agent/ports/out/agent-folder.reader.ts";
import type { CapabilityGateway } from "../../agent/ports/out/capability.gateway.ts";
import { CommitTurnCommand } from "../../engine/commit-turn/commit-turn.command.ts";
import type {
  CommitTasks,
  TaskReads,
  ThreadContextReads,
} from "../../engine/entity-use-cases.ts";
import { RunToolCallCommand } from "../../engine/run-tool-call/run-tool-call.command.ts";
import type { RunToolCallPort } from "../../engine/run-tool-call/run-tool-call.port.ts";
import { newEffects } from "../../engine/run-tool-call/turn-effects.ts";
import { agentToolSpecs } from "../../engine/tool-call/bus-tools.ts";
import type {
  CommitRepositories,
  FeatureToolRepositories,
} from "../../engine/tool-call/tool-call-context.ts";
import { buildContext, HISTORY_LIMIT } from "../../engine/turn-context.ts";
import { whenFree } from "../../engine/when-free.ts";
import type { Message } from "../../message/domain/model/message.ts";
import type { MessageQueue } from "../../message/ports/out/message.queue.ts";
import type { ThreadReader } from "../../message/ports/out/thread.reader.ts";
import { GetThreadContextQuery } from "../../message/queries/get-thread-context/get-thread-context.query.ts";
import type {
  Attempt,
  ChatMessage,
  ModelEvent,
  Served,
  Usage,
} from "../../model/domain/model/model-call.ts";
import type { ModelGatewayFactory } from "../../model/ports/out/model-gateway.factory.ts";
import type { Clock } from "../../shared/clock.ts";
import type { EventPublisher } from "../../shared/event.publisher.ts";
import { ChargeTaskCommand } from "../../task/commands/charge-task/charge-task.command.ts";
import type { ChargeTaskPort } from "../../task/ports/in/charge-task.port.ts";
import { MetricsTracker } from "../../turn/domain/model/metrics-tracker.ts";
import type { ToolCall } from "../../turn/domain/model/tool-call.ts";

/** Model rounds per turn before the loop stops calling tools. */
export const MAX_TOOL_ROUNDS = 5;
/** The same with a capability such as a browser, where each step is a call (ADR 0100). */
export const MAX_CAPABILITY_TOOL_ROUNDS = 25;

export type TurnDeps = {
  store: CommitRepositories &
    FeatureToolRepositories &
    Pick<MessageQueue, "release" | "history"> &
    Pick<ThreadReader, "threadTurns" | "threadTainted">;
  /** What the turn's commit and its tools ask of the task entity. */
  tasks: CommitTasks &
    TaskReads &
    ThreadContextReads & { chargeTask: ChargeTaskPort };
  models: ModelGatewayFactory;
  /** Times the turn for its metrics. */
  clock: Clock;
  /** Optional live events for a UI; the turn works the same without them. */
  events?: EventPublisher;
  /** Starts capability servers and writes their prompt (ADR 0100). */
  capabilities: CapabilityGateway;
  /** Runs one tool call through the gate and holds what it produces. */
  runToolCall: RunToolCallPort;
};

type Reply = {
  text: string;
  calls: ToolCall[];
  usage?: Usage;
  route?: Extract<ModelEvent, { type: "route" }>;
  served?: Served;
  attempts?: Attempt[];
  costUsd?: number;
};

async function collect(events: AsyncIterable<ModelEvent>): Promise<Reply> {
  const texts: string[] = [];
  const reply: Reply = { text: "", calls: [] };
  for await (const e of events) {
    if (e.type === "text") texts.push(e.text);
    if (e.type === "tool_call") reply.calls.push(e.call);
    if (e.type === "route") reply.route = e;
    if (e.type === "done") {
      if (e.usage) reply.usage = e.usage;
      if (e.served) reply.served = e.served;
      if (e.attempts) reply.attempts = e.attempts;
      if (e.costUsd !== undefined) reply.costUsd = e.costUsd;
    }
  }
  reply.text = texts.join("\n");
  return reply;
}

/**
 * One turn for a claimed message: build context, call the model, run tools through
 * the gate, then commit outgoing messages, audit rows, the turn record and `complete`
 * in one transaction. Throws on failure without committing anything.
 * Returns the turn's final text.
 */
export async function runTurn(
  trigger: Message,
  agent: AgentFolderReader,
  deps: TurnDeps,
  /** Aborted when the human cancels the thread (ADR 0058): no more rounds. */
  signal?: AbortSignal,
): Promise<{ output: string }> {
  // Fresh read, with agent.ts: edits apply on this turn (ADR 0082).
  const loaded = await agent.loadWithCode();
  const { tools, code } = loaded;
  // The features' context for this turn, such as its project notes (ADR 0132).
  const spec = withTurnContext(
    loaded.spec,
    deps.store,
    trigger.thread,
    agent.memoryRoot,
    agent.pluginAgentsOf,
  );
  if (!spec.model) throw new Error(`agent '${spec.id}' has no model`);
  const alias = spec.model;
  const model = deps.models.get(alias);
  const history = deps.store.history(spec.id, trigger.thread, HISTORY_LIMIT);
  const messages: ChatMessage[] = buildContext(
    spec,
    history,
    trigger,
    await contextText(code, spec, trigger),
    deps.capabilities.prompt(spec),
  );
  const fx = newEffects();
  const thread = deps.tasks.getThreadContext.execute(
    new GetThreadContextQuery(trigger),
  );
  // What a router's rules look at (ADR 0062).
  const context = {
    agent: spec.id,
    tags: spec.tags ?? [],
    from: trigger.from,
    body: trigger.body,
  };
  // The agent's capability servers, open for this turn only (ADR 0100).
  const capabilities = spec.capabilities
    ? await deps.capabilities.open(spec)
    : undefined;
  const toolSpecs = [...agentToolSpecs(spec), ...(capabilities?.specs ?? [])];
  const maxRounds = capabilities ? MAX_CAPABILITY_TOOL_ROUNDS : MAX_TOOL_ROUNDS;
  let lastRoute: string | undefined;
  // Tokens, context and time (ADR 0053); a native turn has no process of its own.
  const tracker = new MetricsTracker(
    () => deps.clock.now(),
    model.contextWindow,
  );
  const emitMetrics = () =>
    deps.events?.publish({
      type: "turn_metrics",
      agent: spec.id,
      messageId: trigger.id,
      metrics: tracker.snapshot(),
    });

  // A run that does not commit still spent its model calls (ADR 0192).
  const charged = async (err: unknown): Promise<never> => {
    await whenFree(deps.clock, "charge run", () =>
      deps.tasks.chargeTask.execute(
        new ChargeTaskCommand(trigger.thread, tracker.snapshot().costUsd),
      ),
    );
    throw err;
  };

  try {
    for (let round = 1; ; round++) {
      signal?.throwIfAborted();
      deps.events?.publish({
        type: "model_call",
        agent: spec.id,
        messageId: trigger.id,
        round,
      });
      const { text, calls, usage, route, served, attempts, costUsd } =
        await collect(
          model.complete({ model: alias, messages, tools: toolSpecs, context }),
        );
      if (route && `${route.rule}>${route.target}` !== lastRoute) {
        lastRoute = `${route.rule}>${route.target}`;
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
        emitMetrics();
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
      if (calls.length === 0) break;
      if (round > maxRounds) {
        // No readable call in the whole turn and nothing said: a failure,
        // not an answer.
        const unreadable = (c: ToolCall) => c.invalid !== undefined;
        if (!text && [...fx.toolCalls, ...calls].every(unreadable)) {
          throw new Error(
            `stopped after ${maxRounds} tool rounds: ${calls[0]?.invalid}`,
          );
        }
        fx.texts.push(`[stopped: more than ${maxRounds} tool rounds]`);
        break;
      }
      messages.push({ role: "assistant", content: text, toolCalls: calls });
      const scope = {
        trigger,
        spec,
        agent,
        tools,
        thread,
        ...(capabilities && { capabilities }),
      };
      for (const call of calls) {
        const content = await deps.runToolCall.execute(
          new RunToolCallCommand(call, fx, scope),
        );
        messages.push({ role: "tool", toolCallId: call.id, content });
      }
    }
  } catch (err) {
    return await charged(err);
  } finally {
    await capabilities?.close();
  }

  const output = fx.texts.join("\n");
  if (signal?.aborted) await charged(signal.reason);
  const commit = {
    trigger,
    agent: spec.id,
    output,
    toolCalls: fx.toolCalls,
    outgoing: fx.outgoing,
    audit: fx.audit,
    steps: fx.steps,
    metrics: tracker.snapshot(),
    questions: fx.questions,
    taskOps: fx.taskOps,
  };
  await whenFree(deps.clock, "commit turn", () =>
    deps.tasks.commitTurn.execute(new CommitTurnCommand(commit)),
  ).catch(charged);
  return { output };
}
