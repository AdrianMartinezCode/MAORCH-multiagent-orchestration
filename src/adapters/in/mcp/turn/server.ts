import { randomUUID } from "node:crypto";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import type { LoadedAgent } from "../../../../core/agent/domain/model/agent-code.ts";
import type {
  ApprovalUseCases,
  EntityDeps,
  TaskReads,
  ThreadContextReads,
} from "../../../../core/engine/entity-use-cases.ts";
import type { OpenTurn } from "../../../../core/engine/open-turn.ts";
import type { RunningTurnRegistry } from "../../../../core/engine/running-turn.registry.ts";
import { agentToolSpecs } from "../../../../core/engine/tool-call/bus-tools.ts";
import {
  pluginsEnv,
  taskContextOf,
} from "../../../../core/engine/tool-call/plugins-env.ts";
import { runTool } from "../../../../core/engine/tool-call/run-tool.ts";
import type { ToolCallContext } from "../../../../core/engine/tool-call/tool-call-context.ts";
import type { AuditEntry } from "../../../../core/gate/domain/model/audit-entry.ts";
import { stepDecision } from "../../../../core/gate/domain/model/gate-result.ts";
import type { AnnounceEndedThreadsPort } from "../../../../core/message/ports/in/announce-ended-threads.port.ts";
import { GetThreadContextQuery } from "../../../../core/message/queries/get-thread-context/get-thread-context.query.ts";
import { AgentConfigError } from "../../../../core/shared/agent-config.error.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { EventPublisher } from "../../../../core/shared/event.publisher.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import type { ApplyTaskChangesPort } from "../../../../core/task/ports/in/apply-task-changes.port.ts";
import { FindThreadTaskQuery } from "../../../../core/task/queries/find-thread-task/find-thread-task.query.ts";
import type { ToolCall } from "../../../../core/turn/domain/model/tool-call.ts";
import type { FeatureStore } from "../../../../features/feature-deps.ts";
import type { FeatureUseCases } from "../../../../features/types.ts";

export type AgentbusDeps = {
  store: FeatureStore;
  features: FeatureUseCases;
  tasks: TaskReads &
    ThreadContextReads & {
      applyTaskChanges: ApplyTaskChangesPort;
      announceEndedThreads: AnnounceEndedThreadsPort;
    };
  gate: ToolCallContext["gate"];
  approvals: ApprovalUseCases;
  events: EventPublisher;
  ids: IdGenerator;
  clock: Clock;
  /** For the plugin tools (ADR 0160). */
  pluginsFile?: string;
  cancels?: RunningTurnRegistry;
} & EntityDeps;

/**
 * The agent with its code tools (ADR 0082). A broken `agent.ts` leaves only
 * the built-in tools, so the agent can still send and finish its turn.
 */
async function loaded(turn: OpenTurn): Promise<LoadedAgent> {
  try {
    return await turn.agent.loadWithCode();
  } catch (err) {
    if (!(err instanceof AgentConfigError) || !err.file.endsWith("agent.ts")) {
      throw err;
    }
    process.stderr.write(`agentbus: ${err.message}\n`);
    return {
      spec: turn.agent.load(),
      tools: new Map(),
      code: { tools: new Map() },
    };
  }
}

/** The MCP server for one request, acting for the agent of `turn` (ADR 0023). */
function agentbus(turn: OpenTurn, deps: AgentbusDeps): Server {
  const server = new Server(
    { name: "agentbus", version: "0.1.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const { spec } = await loaded(turn);
    return {
      tools: agentToolSpecs(spec).map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.parameters as { type: "object" },
      })),
    };
  });
  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const call: ToolCall = {
      id: randomUUID(),
      name: req.params.name,
      args: req.params.arguments ?? {},
    };
    const { spec, tools } = await loaded(turn);
    const plugins = pluginsEnv(deps);
    const task = taskContextOf(
      deps.tasks.findThreadTask.execute(
        new FindThreadTaskQuery(turn.message.thread),
      ),
    );
    let audited: AuditEntry | undefined;
    const { content, decision } = await runTool(call, {
      trigger: turn.message,
      spec,
      agent: turn.agent,
      gate: deps.gate,
      agents: deps.agents,
      listPlugins: deps.listPlugins,
      workflows: deps.workflows,
      readWorkflow: deps.readWorkflow,
      projectRoot: deps.projectRoot,
      agentsDir: deps.agentsDir,
      ids: deps.ids,
      clock: deps.clock,
      thread: deps.tasks.getThreadContext.execute(
        new GetThreadContextQuery(turn.message),
      ),
      approvals: deps.approvals,
      store: deps.store,
      features: deps.features,
      events: deps.events,
      tasks: deps.tasks,
      // The call already happened; write its decision now, like the hook does.
      audit: (entry) => {
        audited = entry;
        deps.store.audit(entry);
      },
      // Held in the turn until the runner commits it (ADR 0014).
      outgoing: turn.outgoing,
      questions: turn.questions,
      taskOps: turn.taskOps,
      tools,
      path: "agentbus",
      ...(plugins && { plugins }),
      ...(task && { task }),
    });
    turn.toolCalls.push(call);
    turn.steps.push({
      kind: "tool_call",
      name: call.name,
      args: call.args,
      result: content,
      ...(decision && { decision: stepDecision(decision) }),
    });
    deps.events.publish({
      type: "tool_result",
      agent: spec.id,
      messageId: turn.message.id,
      call,
      result: content,
      ...(decision && { decision: stepDecision(decision) }),
      ...(audited && {
        audit: { action: audited.action, args: audited.args },
      }),
    });
    return {
      content: [{ type: "text", text: content }],
      isError: content.startsWith("error:"),
    };
  });
  return server;
}

/**
 * Answers one MCP request over stateless streamable HTTP: a fresh server and
 * transport per request, JSON responses, no MCP sessions. The caller has already
 * matched the per-turn token to `turn`.
 */
export async function handleAgentbus(
  req: Request,
  turn: OpenTurn,
  deps: AgentbusDeps,
): Promise<Response> {
  const server = agentbus(turn, deps);
  // No sessionIdGenerator: stateless mode.
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    await server.close();
  }
}
