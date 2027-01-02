import { registry } from "../../../features/registry.ts";
import { AgentNotFoundError } from "../../agent/domain/errors/agent-not-found.error.ts";
import { teamRoles } from "../../agent/domain/model/team.ts";
import type { FindAgentListingPort } from "../../agent/ports/in/find-agent-listing.port.ts";
import type { LoadTeamsPort } from "../../agent/ports/in/load-teams.port.ts";
import { FindAgentListingQuery } from "../../agent/queries/find-agent-listing/find-agent-listing.query.ts";
import { LoadTeamsQuery } from "../../agent/queries/load-teams/load-teams.query.ts";
import type { ListPendingApprovalsPort } from "../../approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { GetAgentRulesPort } from "../../gate/ports/in/get-agent-rules.port.ts";
import type { ListReachableAgentsPort } from "../../gate/ports/in/list-reachable-agents.port.ts";
import { GetAgentRulesQuery } from "../../gate/queries/get-agent-rules/get-agent-rules.query.ts";
import { ListReachableAgentsQuery } from "../../gate/queries/list-reachable-agents/list-reachable-agents.query.ts";
import type { GetAgentActivityPort } from "../../turn/ports/in/get-agent-activity.port.ts";
import { GetAgentActivityQuery } from "../../turn/queries/get-agent-activity/get-agent-activity.query.ts";
import { recommendedShapes } from "../../workflow/domain/model/recommended-shapes.ts";
import type { ShapeRunsReader } from "../../workflow/ports/out/shape-runs.reader.ts";
import type { ListWorktreesPort } from "../../worktree/ports/in/list-worktrees.port.ts";
import { ListWorktreesQuery } from "../../worktree/queries/list-worktrees/list-worktrees.query.ts";
import type { LiveAgentRegistry } from "../live-agent.registry.ts";
import type {
  FindAgentDetailsPort,
  FoundAgentDetails,
} from "./find-agent-details.port.ts";
import type { FindAgentDetailsQuery } from "./find-agent-details.query.ts";

export class FindAgentDetailsUseCase implements FindAgentDetailsPort {
  constructor(
    private readonly findListing: FindAgentListingPort,
    private readonly getAgentRules: GetAgentRulesPort,
    private readonly loadTeams: LoadTeamsPort,
    private readonly listReachableAgents: ListReachableAgentsPort,
    private readonly listPendingApprovals: ListPendingApprovalsPort,
    private readonly liveAgents: Pick<LiveAgentRegistry, "live">,
    private readonly listWorktrees: ListWorktreesPort,
    private readonly shapeRuns: Pick<ShapeRunsReader, "shapes">,
    private readonly getAgentActivity: GetAgentActivityPort,
  ) {}

  async execute({ id }: FindAgentDetailsQuery): Promise<FoundAgentDetails> {
    const agent = this.findListing.execute(new FindAgentListingQuery(id));
    if (!agent) throw new AgentNotFoundError(`no agent '${id}'`);
    // A broken agent.md still shows its activity.
    const rules = this.getAgentRules.execute(
      new GetAgentRulesQuery(agent.spec),
    );
    const { teams } = this.loadTeams.execute(new LoadTeamsQuery());
    // A broken agent.md still has its team, which recommends shapes too.
    const team = teamRoles(teams).get(id)?.team;
    const named = [
      ...(agent.spec?.workflows ?? []).map((w) => w.name),
      ...(teams.find((t) => t.id === team)?.workflowNames ?? []),
    ];
    // The keys are read in this order, all of them before the wait for git, so
    // the answer is of one moment.
    const found = {
      agent,
      views: Object.assign(
        {},
        ...registry.features.map((f) => f.agentView?.(agent) ?? {}),
      ),
      rules,
      reaches:
        this.listReachableAgents.execute(
          new ListReachableAgentsQuery("messages"),
        ).messages[id] ?? [],
      approvals: this.listPendingApprovals
        .execute(new ListPendingApprovalsQuery())
        .filter((a) => a.agent === id),
      live: this.liveAgents.live(id),
      worktrees: this.listWorktrees.execute(new ListWorktreesQuery(id)),
      workflows: recommendedShapes(this.shapeRuns.shapes(), id, named).map(
        (s) => s.name,
      ),
      activity: this.getAgentActivity.execute(new GetAgentActivityQuery(id)),
    };
    const { worktrees, ...read } = found;
    const { instances, total } = await worktrees;
    return { ...read, instances, instancesTotal: total };
  }
}
