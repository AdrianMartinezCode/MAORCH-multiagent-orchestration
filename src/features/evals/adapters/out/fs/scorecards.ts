// Reads what the scorecards are built from: the project's agents and teams,
// its profile files and the git history of each target's folder (ADR 0162 §2).
import type { ListAgentSpecsPort } from "../../../../../core/agent/ports/in/list-agent-specs.port.ts";
import type { LoadTeamsPort } from "../../../../../core/agent/ports/in/load-teams.port.ts";
import { ListAgentSpecsQuery } from "../../../../../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import { LoadTeamsQuery } from "../../../../../core/agent/queries/load-teams/load-teams.query.ts";
import type { ScorecardReads } from "../../../app/scorecard.ts";
import type { ScorecardsInput } from "../../../app/view.ts";
import { GitVersions } from "../git/git-versions.ts";
import { loadProfiles } from "./profiles.ts";

/** The agents, the teams and the folder the profile files are under. */
export type ScorecardSources = Pick<ScorecardsInput, "specs" | "teams"> & {
  agentsDir: string;
};

/** The sources as the agent queries answer them now. */
export function scorecardSources(deps: {
  agentsDir: string;
  agents: { listSpecs: ListAgentSpecsPort; loadTeams: LoadTeamsPort };
}): ScorecardSources {
  return {
    agentsDir: deps.agentsDir,
    specs: deps.agents.listSpecs.execute(new ListAgentSpecsQuery()),
    teams: deps.agents.loadTeams.execute(new LoadTeamsQuery()).teams,
  };
}

/** Fresh on every call, so an edited agent or profile file applies at once. */
export function scorecardsInput(
  { agentsDir, specs, teams }: ScorecardSources,
  store: ScorecardReads,
): ScorecardsInput {
  const { profiles, errors } = loadProfiles(agentsDir);
  return {
    specs,
    teams,
    profiles,
    profileLoadErrors: errors,
    store,
    versions: new GitVersions(),
  };
}
