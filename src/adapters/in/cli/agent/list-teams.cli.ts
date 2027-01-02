import type { GetTeamRosterPort } from "../../../../core/agent/ports/in/get-team-roster.port.ts";
import { GetTeamRosterQuery } from "../../../../core/agent/queries/get-team-roster/get-team-roster.query.ts";

/**
 * `pnpm cli teams`: prints every team with its lead and members, each broken
 * team file with its error, and the agents in no team, a broken one included
 * (ADR 0096). It only reports: a broken team file does not change the exit code.
 * `getTeamRoster` reads core's agents and teams only, not the plugins'.
 */
export function listTeamsCli(
  {
    getTeamRoster,
    out,
  }: {
    getTeamRoster: GetTeamRosterPort;
    out: (line: string) => void;
  },
  json: boolean,
): void {
  const { teams, errors, noTeam } = getTeamRoster.execute(
    new GetTeamRosterQuery(),
  );
  if (json) {
    out(
      JSON.stringify(
        {
          teams: teams.map((t) => ({
            id: t.id,
            name: t.name,
            description: t.description,
            lead: t.lead,
            members: t.members,
          })),
          errors: errors.map((e) => ({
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
  if (teams.length === 0) out("teams: none");
  for (const t of teams) {
    out(`${t.id}  ${t.name}  (lead: ${t.lead})`);
    out(`  ${t.description}`);
    out(`  members: ${t.members.join(", ")}`);
  }
  if (errors.length > 0) {
    out("broken:");
    for (const e of errors) out(`  ${e.message}`);
  }
  out(`no team: ${noTeam.length > 0 ? noTeam.join(", ") : "none"}`);
}
