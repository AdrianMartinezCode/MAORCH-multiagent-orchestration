import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { AgentState } from "../../../../core/turn/domain/model/live-turn.ts";
import type { agentSteps } from "../../../../core/workflow/domain/model/workflow-listing.ts";

/** What the server knows of an agent's runs, also when its `agent.md` is broken. */
export type AgentRunResponse = {
  state: AgentState;
  running: number;
  pending: number;
};

/** An agent that loads, as the page lists it. */
export const agentResponse = (
  spec: AgentSpec,
  seen: {
    /** Set for a plugin's agent. */
    plugin: string | undefined;
    modelKind: string | undefined;
    workflows: ReturnType<typeof agentSteps>;
    reaches: string[];
    handsTasksTo: string[];
    run: AgentRunResponse;
    queued: number;
  },
) => ({
  id: spec.id,
  ...(seen.plugin && { plugin: seen.plugin }),
  name: spec.name,
  route: spec.route,
  ...(spec.model && { model: spec.model }),
  ...(seen.modelKind && { modelKind: seen.modelKind }),
  ...(spec.team && { team: spec.team, teamRole: spec.teamRole }),
  ...(seen.workflows.length > 0 && { workflows: seen.workflows }),
  canMessage: spec.canMessage,
  reaches: seen.reaches,
  acceptsTasksFrom: spec.acceptsTasksFrom ?? [],
  handsTasksTo: seen.handsTasksTo,
  ...seen.run,
  queued: seen.queued,
});

/** A row of `GET /api/agents`. */
export type AgentResponse =
  | ReturnType<typeof agentResponse>
  | ReturnType<typeof brokenAgentResponse>;

/** An agent that does not load: its id and why. */
export const brokenAgentResponse = (seen: {
  id: string;
  plugin: string | undefined;
  error: string;
  run: AgentRunResponse;
  queued: number;
}) => ({
  id: seen.id,
  ...(seen.plugin && { plugin: seen.plugin }),
  error: seen.error,
  ...seen.run,
  queued: seen.queued,
});
