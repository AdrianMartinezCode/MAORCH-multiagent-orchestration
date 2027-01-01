import { teamRoles } from "../../../../core/agent/domain/model/team.ts";
import { ListAgentListingsQuery } from "../../../../core/agent/queries/list-agent-listings/list-agent-listings.query.ts";
import { LoadTeamsQuery } from "../../../../core/agent/queries/load-teams/load-teams.query.ts";
import type { AgentUseCases } from "../../../../core/engine/entity-use-cases.ts";

/**
 * `pnpm cli teams`: prints every team with its lead and members, each broken
 * team file with its error, and the agents in no team, a broken one included
 * (ADR 0096). It only reports: a broken team file does not change the exit code.
 * `agents` reads core's agents and teams only, not the plugins'.
 */
export function listTeamsCli(
  {
    agents,
    out,
  }: {
    agents: Pick<AgentUseCases, "loadTeams" | "listListings">;
    out: (line: string) => void;
  },
  json: boolean,
): void {
  const load = agents.loadTeams.execute(new LoadTeamsQuery());
  const inTeam = teamRoles(load.teams);
  const noTeam = agents.listListings
    .execute(new ListAgentListingsQuery())
    .map((a) => a.id)
    .filter((id) => !inTeam.has(id))
    .sort();
  if (json) {
    out(
      JSON.stringify(
        {
          teams: load.teams.map((t) => ({
            id: t.id,
            name: t.name,
            description: t.description,
            lead: t.lead,
            members: t.members,
          })),
          errors: load.errors.map((e) => ({
            file: e.file,
            message: e.message,
          })),
          noTeam,
        },
        null,
        2,
      ),
    );
    return;
  }
  if (load.teams.length === 0) out("teams: none");
  for (const t of load.teams) {
    out(`${t.id}  ${t.name}  (lead: ${t.lead})`);
    out(`  ${t.description}`);
    out(`  members: ${t.members.join(", ")}`);
  }
  if (load.errors.length > 0) {
    out("broken:");
    for (const e of load.errors) out(`  ${e.message}`);
  }
  out(`no team: ${noTeam.length > 0 ? noTeam.join(", ") : "none"}`);
}
