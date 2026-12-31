import type { Hono } from "hono";
import { teamRoles } from "../../../../core/agent/domain/model/team.ts";
import type { FindAgentListingPort } from "../../../../core/agent/ports/in/find-agent-listing.port.ts";
import type { ListAgentSpecsPort } from "../../../../core/agent/ports/in/list-agent-specs.port.ts";
import type { LoadTeamsPort } from "../../../../core/agent/ports/in/load-teams.port.ts";
import { FindAgentListingQuery } from "../../../../core/agent/queries/find-agent-listing/find-agent-listing.query.ts";
import { ListAgentSpecsQuery } from "../../../../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import { LoadTeamsQuery } from "../../../../core/agent/queries/load-teams/load-teams.query.ts";
import type { EntityDeps } from "../../../../core/app/act.ts";
import type { ListPendingApprovalsPort } from "../../../../core/approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../../../core/approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { LiveTurn } from "../../../../core/domain/events.ts";
import { attachedNames } from "../../../../core/domain/workflows/listing.ts";
import { registry } from "../../../../features/registry.ts";
import type { AgentDetailsQueries } from "../../../../ports/store/agent-activity.ts";
import {
  defaultWorktreesDir,
  listInstances,
} from "../../../out/claude/instances.ts";
import { agentFacts } from "../../../out/swipl/facts.ts";
import type { Reaches } from "../../../out/swipl/reach.ts";
import { ruleNames } from "../../../out/swipl/rules.ts";
import {
  type AgentDetails,
  brokenDefinitionResponse,
  definitionResponse,
} from "./agent-details.response.ts";

export type FindAgentRouteDeps = {
  /** Its activity, and what the instances list reads. */
  store: Pick<AgentDetailsQueries, "activity"> &
    Parameters<typeof listInstances>[0]["store"];
  findListing: FindAgentListingPort;
  /** For the instances list. */
  listSpecs: ListAgentSpecsPort;
  loadTeams: LoadTeamsPort;
  workflows: Pick<EntityDeps["workflows"], "workflows">;
  listPendingApprovals: ListPendingApprovalsPort;
  agentsDir: string;
  reaches: Reaches;
  /** The gate's rules folder, to list the files every decision consults. */
  rulesDir?: string;
  /** Where Claude worktrees live; default `data/worktrees` next to the agents folder. */
  worktreesDir?: string;
  /** The agent's running turns, kept from live events (ADR 0053). */
  live?: (agent: string) => LiveTurn[];
};

const fact = ({ name, args }: { name: string; args: unknown[] }) =>
  `${name}(${args.map(String).join(", ")})`;

function ruleFiles(dir: string | undefined): string[] {
  if (!dir) return [];
  try {
    return ruleNames(dir);
  } catch {
    return [];
  }
}

/** `GET /api/agents/:id`: everything about one agent (ADR 0045). */
export function findAgentRoute(app: Hono, deps: FindAgentRouteDeps): void {
  app.get("/api/agents/:id", (c) => {
    const id = c.req.param("id");
    const agent = deps.findListing.execute(new FindAgentListingQuery(id));
    if (!agent) return c.json({ error: `no agent '${id}'` }, 404);
    let definition: AgentDetails["definition"];
    let facts: string[] = [];
    let specTeam: string | undefined;
    try {
      if (!agent.spec) throw agent.error;
      definition = definitionResponse(agent.spec);
      facts = agentFacts([agent.spec]).map(fact);
      specTeam = agent.spec.team;
    } catch (e) {
      // A broken agent.md still shows its activity.
      definition = brokenDefinitionResponse(e);
    }
    const { teams } = deps.loadTeams.execute(new LoadTeamsQuery());
    const team = teamRoles(teams).get(id)?.team ?? specTeam;
    const details: AgentDetails = {
      id,
      definition,
      // Each feature's view, at this key position (ADR 0132).
      ...Object.assign(
        {},
        ...registry.features.map((f) => f.agentView?.(agent) ?? {}),
      ),
      rules: {
        facts,
        reaches: deps.reaches()[id] ?? [],
        files: ruleFiles(deps.rulesDir),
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
      ...deps.store.activity(id),
    };
    return c.json(details);
  });
}
