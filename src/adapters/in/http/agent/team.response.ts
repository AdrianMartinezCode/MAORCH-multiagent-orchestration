import type { TeamView } from "../../../../contract/views.ts";
import type { Team } from "../../../../core/agent/domain/model/team.ts";

/** A row of `GET /api/teams`: the page's contract type. */
export type TeamResponse = TeamView;

/**
 * A plugin's team is `<plugin>.<folder>`, and core's ids hold no dot, so the
 * prefix names its plugin (ADR 0154).
 */
export function teamResponse(
  { id, name, description, lead, members }: Team,
  workflows: string[],
): TeamResponse {
  const dot = id.indexOf(".");
  return {
    id,
    ...(dot > 0 && { plugin: id.slice(0, dot) }),
    name,
    description,
    lead,
    members,
    workflows,
  };
}
