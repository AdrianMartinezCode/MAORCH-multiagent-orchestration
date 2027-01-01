// The queries behind the page's agents and teams: they join several entities,
// so they are built after each of them.

import type { ListPendingApprovalsPort } from "../core/approval/ports/in/list-pending-approvals.port.ts";
import type { AgentUseCases } from "../core/engine/entity-use-cases.ts";
import { FindAgentDetailsUseCase } from "../core/engine/find-agent-details/find-agent-details.use-case.ts";
import { ListAgentOverviewsUseCase } from "../core/engine/list-agent-overviews/list-agent-overviews.use-case.ts";
import { ListTeamOverviewsUseCase } from "../core/engine/list-team-overviews/list-team-overviews.use-case.ts";
import type { LiveAgentRegistry } from "../core/engine/live-agent.registry.ts";
import type { GetAgentRulesPort } from "../core/gate/ports/in/get-agent-rules.port.ts";
import type { ListReachableAgentsPort } from "../core/gate/ports/in/list-reachable-agents.port.ts";
import type { CountQueuedMessagesPort } from "../core/message/ports/in/count-queued-messages.port.ts";
import type { FindModelKindPort } from "../core/model/ports/in/find-model-kind.port.ts";
import type { ListPendingQuestionsPort } from "../core/question/ports/in/list-pending-questions.port.ts";
import type { GetAgentActivityPort } from "../core/turn/ports/in/get-agent-activity.port.ts";
import type { WorkflowRepository } from "../core/workflow/ports/out/workflow.repository.ts";
import type { ListWorktreesPort } from "../core/worktree/ports/in/list-worktrees.port.ts";

export type AgentPagesModuleDeps = {
  agents: Pick<AgentUseCases, "listListings" | "findListing" | "loadTeams">;
  workflows: WorkflowRepository;
  liveAgents: LiveAgentRegistry;
  countQueuedMessages: CountQueuedMessagesPort;
  listPendingApprovals: ListPendingApprovalsPort;
  listPendingQuestions: ListPendingQuestionsPort;
  listReachableAgents: ListReachableAgentsPort;
  getAgentRules: GetAgentRulesPort;
  getAgentActivity: GetAgentActivityPort;
  listWorktrees: ListWorktreesPort;
  findModelKind?: FindModelKindPort;
};

export function agentPagesModule(d: AgentPagesModuleDeps) {
  const { listListings, findListing, loadTeams } = d.agents;
  return {
    listAgentOverviews: new ListAgentOverviewsUseCase(
      listListings,
      d.listReachableAgents,
      d.countQueuedMessages,
      d.listPendingApprovals,
      d.listPendingQuestions,
      d.workflows,
      d.liveAgents,
      d.findModelKind,
    ),
    findAgentDetails: new FindAgentDetailsUseCase(
      findListing,
      d.getAgentRules,
      loadTeams,
      d.listReachableAgents,
      d.listPendingApprovals,
      d.liveAgents,
      d.listWorktrees,
      d.workflows,
      d.getAgentActivity,
    ),
    listTeamOverviews: new ListTeamOverviewsUseCase(loadTeams, d.workflows),
  };
}
