import type { AgentDetails } from "../../../../contract/views.ts";
import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { FoundAgentDetails } from "../../../../core/engine/find-agent-details/find-agent-details.port.ts";

export type { AgentDetails };
/** `GET /api/agents/:id`: the page's contract type. */
export type AgentDetailsResponse = AgentDetails;

export function agentDetailsResponse({
  agent,
  views,
  rules,
  reaches,
  approvals,
  live,
  instances,
  instancesTotal,
  workflows,
  activity,
}: FoundAgentDetails): AgentDetailsResponse {
  return {
    id: agent.id,
    definition: agent.spec
      ? definitionResponse(agent.spec)
      : brokenDefinitionResponse(agent.error),
    // Each feature's view, at this key position (ADR 0132).
    ...views,
    rules: { facts: rules.facts, reaches, files: rules.files },
    approvals,
    live,
    instances: instances.map(({ path: _, workspace: __, ...rest }) => rest),
    instancesTotal,
    workflows,
    ...activity,
  };
}

/** What `agent.md` says, as the details show it. */
function definitionResponse(spec: AgentSpec): AgentDetails["definition"] {
  const {
    dir: _,
    systemPrompt,
    featureContext: __,
    soul = "",
    user = "",
    ...frontmatter
  } = spec;
  return { frontmatter, systemPrompt, soul, user };
}

/** An `agent.md` that does not load: why. */
const brokenDefinitionResponse = (e: unknown): AgentDetails["definition"] => ({
  error: e instanceof Error ? e.message : String(e),
});
