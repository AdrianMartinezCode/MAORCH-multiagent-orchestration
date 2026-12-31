import { withTurnContext } from "../../../features/context.ts";
import {
  type AgentTool,
  contextText,
} from "../../agent/domain/model/agent-code.ts";
import type { AgentSpec } from "../../agent/domain/model/agent-spec.ts";
import type { AgentFolderReader } from "../../agent/ports/out/agent-folder.reader.ts";
import type {
  CapabilityGateway,
  CapabilitySession,
} from "../../agent/ports/out/capability.gateway.ts";
import { CommitTurnCommand } from "../../engine/commit-turn/commit-turn.command.ts";
import type {
  ApprovalUseCases,
  CommitTasks,
  EntityDeps,
  TaskReads,
  ThreadContextReads,
} from "../../engine/entity-use-cases.ts";
import type { RunningTurnRegistry } from "../../engine/running-turn.registry.ts";
import { agentToolSpecs } from "../../engine/tool-call/bus-tools.ts";
import { runTool } from "../../engine/tool-call/run-tool.ts";
import type {
  CommitRepositories,
  FeatureToolRepositories,
} from "../../engine/tool-call/tool-call-context.ts";
import { whenFree } from "../../engine/when-free.ts";
import type { AuditEntry } from "../../gate/domain/model/audit-entry.ts";
import type { ThreadContext } from "../../gate/domain/model/gate-input.ts";
import { stepDecision } from "../../gate/domain/model/gate-result.ts";
import type { ActionPolicy } from "../../gate/ports/out/action.policy.ts";
import type {
  Message,
  NewMessage,
} from "../../message/domain/model/message.ts";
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
import type { NewQuestion } from "../../question/domain/model/question.ts";
import type { Clock } from "../../shared/clock.ts";
import type { EventPublisher } from "../../shared/event.publisher.ts";
import type { IdGenerator } from "../../shared/id.generator.ts";
import { ChargeTaskCommand } from "../../task/commands/charge-task/charge-task.command.ts";
import type { TaskChange } from "../../task/domain/model/task-change.ts";
import type { ChargeTaskPort } from "../../task/ports/in/charge-task.port.ts";
import { MetricsTracker } from "../../turn/domain/model/metrics-tracker.ts";
import type { ToolCall } from "../../turn/domain/model/tool-call.ts";
import type { TurnStep } from "../../turn/domain/model/turn-step.ts";
import { buildContext, HISTORY_LIMIT } from "../context.ts";
import {
  type PluginsEnvSource,
  pluginsEnv,
  taskOfThread,
} from "../plugins-env.ts";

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
  gate: ActionPolicy;
  /** What settles an `ask` or a grant (ADR 0037). */
  approvals: ApprovalUseCases;
  models: ModelGatewayFactory;
  /** Times the turn for its metrics. */
  clock: Clock;
  /** Optional live events for a UI; the turn works the same without them. */
  events?: EventPublisher;
  /** Starts capability servers and writes their prompt (ADR 0100). */
  capabilities: CapabilityGateway;
  /** Fresh ids for what a tool call creates, such as a task. */
  ids: IdGenerator;
  /** The plugin registry file and the cancel registry, for the plugin tools (ADR 0160). */
  pluginsFile?: string;
  cancels?: RunningTurnRegistry;
} & EntityDeps;

/** Everything a turn produces, committed together at the end. */
export type Effects = {
  outgoing: NewMessage[];
  audit: AuditEntry[];
  texts: string[];
  toolCalls: ToolCall[];
  steps: TurnStep[];
  questions: NewQuestion[];
  taskOps: TaskChange[];
};

export const newEffects = (): Effects => ({
  outgoing: [],
  audit: [],
  texts: [],
  toolCalls: [],
  steps: [],
  questions: [],
  taskOps: [],
});

/** What a turn's tool calls act for: the trigger, the agent, its code tools. */
export type ToolScope = {
  trigger: Message;
  spec: AgentSpec;
  agent: AgentFolderReader;
  tools: Map<string, AgentTool>;
  thread: ThreadContext;
  /** The turn's capability servers, for native turns (ADR 0100). */
  capabilities?: CapabilitySession;
};

/**
 * Runs one tool call through the gate (`runTool`), holds its effects in `fx`
 * for the commit, stores it as a step and announces it. Shared by native
 * turns and `runner: code` turns (ADR 0084). Returns the text for the caller.
 */
export async function callTool(
  call: ToolCall,
  fx: Effects,
  scope: ToolScope,
  deps: Pick<
    TurnDeps,
    | "store"
    | "gate"
    | "approvals"
    | "events"
    | keyof EntityDeps
    | "ids"
    | "clock"
    | "pluginsFile"
    | "cancels"
  > & { tasks: PluginsEnvSource["tasks"] & TaskReads },
): Promise<string> {
  const { trigger, spec, agent, tools, thread, capabilities } = scope;
  const plugins = pluginsEnv(deps);
  const task = taskOfThread(deps.store, trigger.thread);
  let audited: AuditEntry | undefined;
  const run = () =>
    runTool(call, {
      trigger,
      spec,
      agent,
      gate: deps.gate,
      agents: deps.agents,
      listPlugins: deps.listPlugins,
      workflows: deps.workflows,
      projectRoot: deps.projectRoot,
      agentsDir: deps.agentsDir,
      ids: deps.ids,
      clock: deps.clock,
      thread,
      tasks: deps.tasks,
      approvals: deps.approvals,
      store: deps.store,
      ...(deps.events && { events: deps.events }),
      audit: (entry) => {
        audited = entry;
        fx.audit.push(entry);
      },
      outgoing: fx.outgoing,
      questions: fx.questions,
      taskOps: fx.taskOps,
      tools,
      ...(capabilities && { capabilities }),
      ...(plugins && { plugins }),
      ...(task && { task }),
    });
  // A call whose arguments could not be read never reaches the gate.
  const { content, decision } =
    call.invalid === undefined
      ? await run()
      : { content: `error: ${call.invalid}`, decision: undefined };
  fx.toolCalls.push(call);
  fx.steps.push({
    kind: "tool_call",
    name: call.name,
    args: call.args,
    result: content,
    ...(decision && { decision: stepDecision(decision) }),
  });
  deps.events?.publish({
    type: "tool_result",
    agent: spec.id,
    messageId: trigger.id,
    call,
    result: content,
    ...(decision && { decision: stepDecision(decision) }),
    ...(audited && {
      audit: { action: audited.action, args: audited.args },
    }),
  });
  return content;
}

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
        const content = await callTool(call, fx, scope, deps);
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
