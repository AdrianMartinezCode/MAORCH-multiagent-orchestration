import { registry } from "../../features/registry.ts";
import type {
  FeatureRepositories,
  Repositories,
  Store,
  Transactional,
} from "../../ports/store/store.ts";
import type { AgentTool } from "../agent/domain/model/agent-code.ts";
import type { AgentSpec } from "../agent/domain/model/agent-spec.ts";
import type { CheckAgentExistsPort } from "../agent/ports/in/check-agent-exists.port.ts";
import type { FindAgentPort } from "../agent/ports/in/find-agent.port.ts";
import type { FindAgentListingPort } from "../agent/ports/in/find-agent-listing.port.ts";
import type { ListAgentListingsPort } from "../agent/ports/in/list-agent-listings.port.ts";
import type { ListAgentSpecsPort } from "../agent/ports/in/list-agent-specs.port.ts";
import type { ListAgentsPort } from "../agent/ports/in/list-agents.port.ts";
import type { ListTeamsPort } from "../agent/ports/in/list-teams.port.ts";
import type { LoadTeamsPort } from "../agent/ports/in/load-teams.port.ts";
import type { ResolveAddressPort } from "../agent/ports/in/resolve-address.port.ts";
import type { AgentFolderReader } from "../agent/ports/out/agent-folder.reader.ts";
import type { CapabilitySession } from "../agent/ports/out/capability.gateway.ts";
import type { CheckApprovalGrantPort } from "../approval/ports/in/check-approval-grant.port.ts";
import type { DecideApprovalPort } from "../approval/ports/in/decide-approval.port.ts";
import type { GrantApprovalPort } from "../approval/ports/in/grant-approval.port.ts";
import type { ListApprovalsPort } from "../approval/ports/in/list-approvals.port.ts";
import type { ListPendingApprovalsPort } from "../approval/ports/in/list-pending-approvals.port.ts";
import type { ListRejectedApprovalsPort } from "../approval/ports/in/list-rejected-approvals.port.ts";
import type { SettleApprovalPort } from "../approval/ports/in/settle-approval.port.ts";
import type { ActionKeyFactory } from "../approval/ports/out/action-key.factory.ts";
import type { CommitTurnPort } from "../engine/commit-turn/commit-turn.port.ts";
import type { ReleaseTurnPort } from "../engine/release-turn/release-turn.port.ts";
import type { AuditEntry } from "../gate/domain/model/audit-entry.ts";
import type { ThreadContext } from "../gate/domain/model/gate-input.ts";
import type { GateResult } from "../gate/domain/model/gate-result.ts";
import type { ActionPolicy } from "../gate/ports/out/action.policy.ts";
import type { AuditLog } from "../gate/ports/out/audit.log.ts";
import type { Message } from "../message/domain/model/message.ts";
import type { AnnounceEndedThreadsPort } from "../message/ports/in/announce-ended-threads.port.ts";
import type { SendMessagePort } from "../message/ports/in/send-message.port.ts";
import type { MessageQueue } from "../message/ports/out/message.queue.ts";
import type { ThreadReader } from "../message/ports/out/thread.reader.ts";
import type { PluginRoot } from "../plugin/domain/model/plugin-root.ts";
import type { ListPluginsPort } from "../plugin/ports/in/list-plugins.port.ts";
import type { NewQuestion } from "../question/domain/model/question.ts";
import type { AskQuestionsPort } from "../question/ports/in/ask-questions.port.ts";
import type { Clock } from "../shared/clock.ts";
import type { EventPublisher } from "../shared/event.publisher.ts";
import type { IdGenerator } from "../shared/id.generator.ts";
import type { TaskChange } from "../task/domain/model/task-change.ts";
import type { ApplyTaskChangesPort } from "../task/ports/in/apply-task-changes.port.ts";
import type { CheckTaskActionPort } from "../task/ports/in/check-task-action.port.ts";
import type { FindDelegationFactsPort } from "../task/ports/in/find-delegation-facts.port.ts";
import type { ListSubtasksPort } from "../task/ports/in/list-subtasks.port.ts";
import type { ListTasksPort } from "../task/ports/in/list-tasks.port.ts";
import type { ResolveTaskWorkspacePort } from "../task/ports/in/resolve-task-workspace.port.ts";
import type { SettleTaskRunPort } from "../task/ports/in/settle-task-run.port.ts";
import type { ToolCall } from "../turn/domain/model/tool-call.ts";
import type { WorkflowRepository } from "../workflow/ports/out/workflow.repository.ts";
import { CORE_STEPS } from "./chain/core-steps.ts";
import { newEffectSink, runChain } from "./chain/run.ts";
import type { ChainState, EffectSink, ToolPath } from "./chain/types.ts";

/**
 * What a tool call reaches through its context: approvals, the task
 * operations, and the repositories features own.
 */
export type ActStore = Pick<
  MessageQueue,
  "get" | "enqueue" | "maxAttempts" | "fail" | "cancelThread"
> &
  Transactional &
  Pick<Repositories, "approvals" | "questions" | "tasks"> &
  Pick<ThreadReader, "threadMessages"> &
  FeatureRepositories;

/** What entry points and tool calls ask of the approvals (ADR 0206). */
/** What a turn's end writes to, until the runners move to `engine` (E7). */
export type CommitStore = Pick<MessageQueue, "complete"> & AuditLog & Store;

/**
 * What a runner that can also write through its tools is given to end a turn:
 * the engine's use case, and the ports a turn's tools ask.
 */
export type CommitTasks = {
  sendMessage: SendMessagePort;
  askQuestions: AskQuestionsPort;
  applyTaskChanges: ApplyTaskChangesPort;
  settleTaskRun: SettleTaskRunPort;
  announceEndedThreads: AnnounceEndedThreadsPort;
  commitTurn: CommitTurnPort;
  releaseTurn: ReleaseTurnPort;
};

export type ApprovalUseCases = {
  settle: SettleApprovalPort;
  decide: DecideApprovalPort;
  grant: GrantApprovalPort;
  /** Every pending request: the human's list. */
  listPending: ListPendingApprovalsPort;
  /** Those an outside caller may see. */
  list: ListApprovalsPort;
  /** Those a person rejected. */
  listRejected: ListRejectedApprovalsPort;
  checkGrant: CheckApprovalGrantPort;
  /** What a grant matches, for a caller that compares requests. */
  actionKeys: ActionKeyFactory;
};

/** What entry points and tool calls ask of the agents and teams (ADR 0206). */
export type AgentUseCases = {
  find: FindAgentPort;
  /** True also for an agent whose file is broken. */
  exists: CheckAgentExistsPort;
  listSpecs: ListAgentSpecsPort;
  listListings: ListAgentListingsPort;
  findListing: FindAgentListingPort;
  loadTeams: LoadTeamsPort;
  listTeams: ListTeamsPort;
  list: ListAgentsPort;
  resolveAddress: ResolveAddressPort;
};

/** The agent queries a turn's tools use. */
export type TurnAgentQueries = Pick<
  AgentUseCases,
  | "find"
  | "exists"
  | "listSpecs"
  | "loadTeams"
  | "listTeams"
  | "list"
  | "resolveAddress"
>;

/** What every entry point and turn gets of the project: its agents, teams, plugins, workflows and folders. */
export type EntityDeps = {
  agents: AgentUseCases;
  listPlugins: ListPluginsPort;
  workflows: WorkflowRepository;
  projectRoot: PluginRoot;
  /** The `agents/` folder. */
  agentsDir: string;
};

/** A message a turn wants to send; enqueued only when the turn commits. */
export type Outgoing = Omit<Message, "id" | "createdAt">;

/**
 * What the plugin tools of an agent with `manages_plugins` need to reach the
 * registry: the inputs of `pluginsDeps` (ADR 0160). Unset on a server with no
 * registry file.
 */
export type PluginsEnv = {
  file: string;
  serverRoot: string;
  /** What `plugins remove` reads and commits in (ADR 0154). */
  store: Transactional & Pick<Repositories, "tasks">;
  tasks: {
    applyTaskChanges: ApplyTaskChangesPort;
    announceEndedThreads: AnnounceEndedThreadsPort;
  };
  clock: Clock;
  events?: EventPublisher;
};

/** The task of the trigger's thread, read from the store (ADR 0160). */
export type TaskContext = { id: string; workspace?: string };

/** What a turn's tools ask of the task entity before and while they run (ADR 0206). */
export type TaskReads = {
  checkTaskAction: CheckTaskActionPort;
  findDelegationFacts: FindDelegationFactsPort;
  listTasks: ListTasksPort;
  listSubtasks: ListSubtasksPort;
  resolveTaskWorkspace: ResolveTaskWorkspacePort;
};

export type ActContext = {
  trigger: Message;
  spec: AgentSpec;
  agent: AgentFolderReader;
  gate: ActionPolicy;
  /** Fresh ids for what the call creates, such as a task (ADR 0142). */
  ids: IdGenerator;
  /** The time, for what the call records (ADR 0142). */
  clock: Clock;
  /** The trigger's thread, for the limit rules (ADR 0035). */
  thread: ThreadContext;
  /** Where an `ask` is recorded and a grant used (ADR 0037). */
  approvals: ApprovalUseCases & { store: ActStore; events?: EventPublisher };
  /** The task reads the task and feedback tools use. */
  tasks: TaskReads;
  /** Native turns buffer audit rows for the commit; agentbus writes them at once. */
  audit: (entry: AuditEntry) => void;
  outgoing: Outgoing[];
  /** Questions to the human, held like `outgoing` until the turn commits (ADR 0055). */
  questions: NewQuestion[];
  /** Task changes, held like `outgoing` until the turn commits (ADR 0065). */
  taskOps: TaskChange[];
  /** Tools from the agent's `agent.ts` (ADR 0082). */
  tools?: Map<string, AgentTool>;
  /** The native turn's capability servers (ADR 0100). */
  capabilities?: CapabilitySession;
  /** Where the call came in; `native` when unset (ADR 0128). */
  path?: ToolPath;
  /** Records the effects the chain's execute stage performed (ADR 0128). */
  effects?: EffectSink;
  /** The plugin registry's inputs, for the plugin tools (ADR 0160). */
  plugins?: PluginsEnv;
  /** The task this turn works on, for the plugin tools (ADR 0160). */
  task?: TaskContext;
} & Omit<EntityDeps, "agents"> & { agents: TurnAgentQueries };

export type ToolOutcome = { content: string; decision?: GateResult };

/**
 * Checks one tool call (a bus tool such as `send_message` or the task tools, a
 * feature's tool, or one of the agent's code tools) with the
 * gate and applies it if allowed. Shared by native turns and the agentbus MCP
 * endpoint, so both kinds of agent get the same checks, texts and guarantees.
 * Every kind, capability tools too, runs on the interceptor chain (ADR 0128).
 */
export async function runTool(
  call: ToolCall,
  ctx: ActContext,
): Promise<ToolOutcome> {
  const state: ChainState = {
    call,
    ctx: {
      ...ctx,
      path: ctx.path ?? "native",
      effects: ctx.effects ?? newEffectSink(),
      agentId: ctx.spec.id,
      messageId: ctx.trigger.id,
    },
  };
  await runChain([...CORE_STEPS, ...registry.interceptors], state);
  return state.outcome ?? { content: `error: unknown tool '${call.name}'` };
}
