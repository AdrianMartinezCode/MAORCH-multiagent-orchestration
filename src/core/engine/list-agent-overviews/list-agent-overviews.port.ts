import type { AgentListing } from "../../agent/domain/model/agent-listing.ts";
import type { UseCase } from "../../shared/use-case.ts";
import type { AgentState } from "../../turn/domain/model/live-turn.ts";
import type { agentSteps } from "../../workflow/domain/model/workflow-listing.ts";
import type { ListAgentOverviewsQuery } from "./list-agent-overviews.query.ts";

/** One agent as the list shows it; a broken one has no model, workflows or reach. */
export type AgentOverview = {
  agent: AgentListing;
  state: AgentState;
  /** Turns running now. */
  running: number;
  /** Approvals and questions waiting for the human. */
  pending: number;
  /** Messages queued for it. */
  queued: number;
  modelKind?: string | undefined;
  /** The workflows it reads in which a step names it. */
  workflows: ReturnType<typeof agentSteps>;
  reaches: string[];
  handsTasksTo: string[];
};

/** Core's agents, then each loaded plugin's (ADR 0154). */
export interface ListAgentOverviewsPort
  extends UseCase<ListAgentOverviewsQuery, AgentOverview[]> {}
