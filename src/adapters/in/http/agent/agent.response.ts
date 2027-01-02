import type { AgentOverview } from "../../../../core/engine/list-agent-overviews/list-agent-overviews.port.ts";

/** A row of `GET /api/agents`. */
export type AgentResponse = ReturnType<typeof agentResponse>;

/**
 * An agent as the page lists it. One whose `agent.md` is broken has its id and
 * why, with what the server knows of its runs.
 */
export const agentResponse = (seen: AgentOverview) => {
  const { agent, state, running, pending, queued } = seen;
  // Absent for core's agents; set for a plugin's, also when it fails to load.
  const plugin = agent.pluginId;
  const run = { state, running, pending };
  if (!agent.spec) {
    const { error } = agent;
    return {
      id: agent.id,
      ...(plugin && { plugin }),
      error: error instanceof Error ? error.message : String(error),
      ...run,
      queued,
    };
  }
  const { spec } = agent;
  return {
    id: spec.id,
    ...(plugin && { plugin }),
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
    ...run,
    queued,
  };
};
