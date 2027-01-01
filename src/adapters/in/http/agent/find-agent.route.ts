import type { Hono } from "hono";
import { teamRoles } from "../../../../core/agent/domain/model/team.ts";
import type { FindAgentListingPort } from "../../../../core/agent/ports/in/find-agent-listing.port.ts";
import type { ListAgentSpecsPort } from "../../../../core/agent/ports/in/list-agent-specs.port.ts";
import type { LoadTeamsPort } from "../../../../core/agent/ports/in/load-teams.port.ts";
import { FindAgentListingQuery } from "../../../../core/agent/queries/find-agent-listing/find-agent-listing.query.ts";
import { ListAgentSpecsQuery } from "../../../../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import { LoadTeamsQuery } from "../../../../core/agent/queries/load-teams/load-teams.query.ts";
import type { ListPendingApprovalsPort } from "../../../../core/approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../../../core/approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { EntityDeps } from "../../../../core/engine/entity-use-cases.ts";
import type { GetAgentRulesPort } from "../../../../core/gate/ports/in/get-agent-rules.port.ts";
import type { ListReachableAgentsPort } from "../../../../core/gate/ports/in/list-reachable-agents.port.ts";
import { GetAgentRulesQuery } from "../../../../core/gate/queries/get-agent-rules/get-agent-rules.query.ts";
import { ListReachableAgentsQuery } from "../../../../core/gate/queries/list-reachable-agents/list-reachable-agents.query.ts";
import type { LiveTurn } from "../../../../core/turn/domain/model/live-turn.ts";
import type { GetAgentActivityPort } from "../../../../core/turn/ports/in/get-agent-activity.port.ts";
import { GetAgentActivityQuery } from "../../../../core/turn/queries/get-agent-activity/get-agent-activity.query.ts";
import { attachedNames } from "../../../../core/workflow/domain/model/workflow-listing.ts";
import { registry } from "../../../../features/registry.ts";
import {
  defaultWorktreesDir,
  listInstances,
} from "../../../out/claude/instances.ts";
import {
  type AgentDetailsResponse,
  brokenDefinitionResponse,
  definitionResponse,
} from "./agent-details.response.ts";

export type FindAgentRouteDeps = {
  /** What the instances list reads. */
  store: Parameters<typeof listInstances>[0]["store"];
  getAgentActivity: GetAgentActivityPort;
  findListing: FindAgentListingPort;
  /** For the instances list. */
  listSpecs: ListAgentSpecsPort;
  loadTeams: LoadTeamsPort;
  workflows: Pick<EntityDeps["workflows"], "workflows">;
  listPendingApprovals: ListPendingApprovalsPort;
  agentsDir: string;
  listReachableAgents: ListReachableAgentsPort;
  getAgentRules: GetAgentRulesPort;
  /** Where Claude worktrees live; default `data/worktrees` next to the agents folder. */
  worktreesDir?: string;
  /** The agent's running turns, kept from live events (ADR 0053). */
  live?: (agent: string) => LiveTurn[];
};

/** `GET /api/agents/:id`: everything about one agent (ADR 0045). */
export function findAgentRoute(app: Hono, deps: FindAgentRouteDeps): void {
  app.get("/api/agents/:id", (c) => {
    const id = c.req.param("id");
    const agent = deps.findListing.execute(new FindAgentListingQuery(id));
    if (!agent) return c.json({ error: `no agent '${id}'` }, 404);
    let definition: AgentDetailsResponse["definition"];
    let specTeam: string | undefined;
    // A broken agent.md still shows its activity.
    if (!agent.spec) {
      definition = brokenDefinitionResponse(agent.error);
    } else {
      definition = definitionResponse(agent.spec);
      specTeam = agent.spec.team;
    }
    const rules = deps.getAgentRules.execute(
      new GetAgentRulesQuery(agent.spec),
    );
    const { teams } = deps.loadTeams.execute(new LoadTeamsQuery());
    const team = teamRoles(teams).get(id)?.team ?? specTeam;
    const details: AgentDetailsResponse = {
      id,
      definition,
      // Each feature's view, at this key position (ADR 0132).
      ...Object.assign(
        {},
        ...registry.features.map((f) => f.agentView?.(agent) ?? {}),
      ),
      rules: {
        facts: rules.facts,
        reaches:
          deps.listReachableAgents.execute(
            new ListReachableAgentsQuery("messages"),
          ).messages[id] ?? [],
        files: rules.files,
      },
      approvals: deps.listPendingApprovals
        .execute(new ListPendingApprovalsQuery())
        .filter((a) => a.agent === id),
      live: deps.live?.(id) ?? [],
      instances: listInstances({
        store: deps.store,
        specs: deps.listSpecs.execute(new ListAgentSpecsQuery()),
        worktreesDir: deps.worktreesDir ?? defaultWorktreesDir(deps.agentsDir),
        agent: id,
      }).map(({ path: _, workspace: __, ...rest }) => rest),
      workflows: attachedNames(deps.workflows.workflows(), [
        `agent:${id}`,
        ...(team ? [`team:${team}`] : []),
      ]),
      ...deps.getAgentActivity.execute(new GetAgentActivityQuery(id)),
    };
    return c.json(details);
  });
}
