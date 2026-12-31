// Agents and teams over HTTP: what the page's Agents tab reads.
import type { Hono } from "hono";
import type { AgentUseCases } from "../../../../core/engine/entity-use-cases.ts";
import { listTurnStepsRoute } from "../turn/list-turn-steps.route.ts";
import { type FindAgentRouteDeps, findAgentRoute } from "./find-agent.route.ts";
import {
  type ListAgentsRouteDeps,
  listAgentsRoute,
} from "./list-agents.route.ts";
import { listTeamsRoute } from "./list-teams.route.ts";

export type AgentRoutesDeps = Omit<ListAgentsRouteDeps, "listListings"> &
  Omit<FindAgentRouteDeps, "findListing" | "listSpecs" | "loadTeams"> & {
    agents: Pick<
      AgentUseCases,
      "listListings" | "findListing" | "listSpecs" | "loadTeams"
    >;
    listTurnSteps: Parameters<typeof listTurnStepsRoute>[1];
  };

export function agentRoutes(app: Hono, deps: AgentRoutesDeps): void {
  const { listListings, findListing, listSpecs, loadTeams } = deps.agents;
  listAgentsRoute(app, { ...deps, listListings });
  findAgentRoute(app, { ...deps, findListing, listSpecs, loadTeams });
  listTurnStepsRoute(app, deps.listTurnSteps);
  listTeamsRoute(app, { loadTeams, workflows: deps.workflows });
}
