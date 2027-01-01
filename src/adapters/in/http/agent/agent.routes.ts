// Agents and teams over HTTP: what the page's Agents tab reads.
import type { Hono } from "hono";
import type { FindAgentDetailsPort } from "../../../../core/engine/find-agent-details/find-agent-details.port.ts";
import type { ListAgentOverviewsPort } from "../../../../core/engine/list-agent-overviews/list-agent-overviews.port.ts";
import type { ListTeamOverviewsPort } from "../../../../core/engine/list-team-overviews/list-team-overviews.port.ts";
import { listTurnStepsRoute } from "../turn/list-turn-steps.route.ts";
import { findAgentRoute } from "./find-agent.route.ts";
import { listAgentsRoute } from "./list-agents.route.ts";
import { listTeamsRoute } from "./list-teams.route.ts";

export type AgentRoutesDeps = {
  listAgentOverviews: ListAgentOverviewsPort;
  findAgentDetails: FindAgentDetailsPort;
  listTeamOverviews: ListTeamOverviewsPort;
  listTurnSteps: Parameters<typeof listTurnStepsRoute>[1];
};

export function agentRoutes(app: Hono, deps: AgentRoutesDeps): void {
  listAgentsRoute(app, deps.listAgentOverviews);
  findAgentRoute(app, deps.findAgentDetails);
  listTurnStepsRoute(app, deps.listTurnSteps);
  listTeamsRoute(app, deps.listTeamOverviews);
}
