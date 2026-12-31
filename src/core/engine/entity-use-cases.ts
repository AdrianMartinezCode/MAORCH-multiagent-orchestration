// The use cases an entry point or a turn is given, by entity (ADR 0206).

import type { CheckAgentExistsPort } from "../agent/ports/in/check-agent-exists.port.ts";
import type { FindAgentPort } from "../agent/ports/in/find-agent.port.ts";
import type { FindAgentListingPort } from "../agent/ports/in/find-agent-listing.port.ts";
import type { ListAgentListingsPort } from "../agent/ports/in/list-agent-listings.port.ts";
import type { ListAgentSpecsPort } from "../agent/ports/in/list-agent-specs.port.ts";
import type { ListAgentsPort } from "../agent/ports/in/list-agents.port.ts";
import type { ListTeamsPort } from "../agent/ports/in/list-teams.port.ts";
import type { LoadTeamsPort } from "../agent/ports/in/load-teams.port.ts";
import type { ResolveAddressPort } from "../agent/ports/in/resolve-address.port.ts";
import type { CheckApprovalGrantPort } from "../approval/ports/in/check-approval-grant.port.ts";
import type { DecideApprovalPort } from "../approval/ports/in/decide-approval.port.ts";
import type { GrantApprovalPort } from "../approval/ports/in/grant-approval.port.ts";
import type { ListApprovalsPort } from "../approval/ports/in/list-approvals.port.ts";
import type { ListPendingApprovalsPort } from "../approval/ports/in/list-pending-approvals.port.ts";
import type { ListRejectedApprovalsPort } from "../approval/ports/in/list-rejected-approvals.port.ts";
import type { SettleApprovalPort } from "../approval/ports/in/settle-approval.port.ts";
import type { ActionKeyFactory } from "../approval/ports/out/action-key.factory.ts";
import type { AnnounceEndedThreadsPort } from "../message/ports/in/announce-ended-threads.port.ts";
import type { GetThreadContextPort } from "../message/ports/in/get-thread-context.port.ts";
import type { SendMessagePort } from "../message/ports/in/send-message.port.ts";
import type { PluginRoot } from "../plugin/domain/model/plugin-root.ts";
import type { ListPluginsPort } from "../plugin/ports/in/list-plugins.port.ts";
import type { AskQuestionsPort } from "../question/ports/in/ask-questions.port.ts";
import type { ApplyTaskChangesPort } from "../task/ports/in/apply-task-changes.port.ts";
import type { CheckTaskActionPort } from "../task/ports/in/check-task-action.port.ts";
import type { FindDelegationFactsPort } from "../task/ports/in/find-delegation-facts.port.ts";
import type { FindTaskChainPort } from "../task/ports/in/find-task-chain.port.ts";
import type { FindThreadTaskPort } from "../task/ports/in/find-thread-task.port.ts";
import type { ListLatestTaskEventsPort } from "../task/ports/in/list-latest-task-events.port.ts";
import type { ListSubtasksPort } from "../task/ports/in/list-subtasks.port.ts";
import type { ListTaskEventsOfTypePort } from "../task/ports/in/list-task-events-of-type.port.ts";
import type { ListTasksPort } from "../task/ports/in/list-tasks.port.ts";
import type { ResolveTaskWorkspacePort } from "../task/ports/in/resolve-task-workspace.port.ts";
import type { SettleTaskRunPort } from "../task/ports/in/settle-task-run.port.ts";
import type { WorkflowRepository } from "../workflow/ports/out/workflow.repository.ts";
import type { CommitTurnPort } from "./commit-turn/commit-turn.port.ts";
import type { ReleaseTurnPort } from "./release-turn/release-turn.port.ts";

/** What entry points and tool calls ask of the approvals (ADR 0206). */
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

/** What a turn's tools ask of the task entity before and while they run (ADR 0206). */
export type TaskReads = {
  checkTaskAction: CheckTaskActionPort;
  findDelegationFacts: FindDelegationFactsPort;
  listTasks: ListTasksPort;
  listSubtasks: ListSubtasksPort;
  resolveTaskWorkspace: ResolveTaskWorkspacePort;
  findTaskChain: FindTaskChainPort;
  findThreadTask: FindThreadTaskPort;
  listLatestTaskEvents: ListLatestTaskEventsPort;
  listTaskEventsOfType: ListTaskEventsOfTypePort;
};

/** What the gate is told of a turn's thread, asked of the message entity. */
export type ThreadContextReads = { getThreadContext: GetThreadContextPort };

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
