import type { AgentDetails } from "../../../../contract/views.ts";
import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";

export type { AgentDetails };
/** `GET /api/agents/:id`: the page's contract type. */
export type AgentDetailsResponse = AgentDetails;

/** What `agent.md` says, as the details show it. */
export function definitionResponse(
  spec: AgentSpec,
): AgentDetails["definition"] {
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
export const brokenDefinitionResponse = (
  e: unknown,
): AgentDetails["definition"] => ({
  error: e instanceof Error ? e.message : String(e),
});
