// Loading the teams reads files and `team:<id>` is rare, so the callers of
// `resolveTarget` and `resolveAction` load them here, only for an address that
// names a team.
import type { Definitions } from "../../ports/definitions.ts";
import {
  addressOf,
  namesTeam,
  type Teams,
} from "../agent/domain/model/team-address.ts";
import type { Action } from "../domain/action.ts";

/** The teams to resolve `named` over: an address, or the action that names one. */
export function teamsFor(
  defs: Pick<Definitions, "teamsDir" | "teams">,
  named: string | Action,
): Teams {
  const address = typeof named === "string" ? named : addressOf(named);
  const load =
    address !== undefined && namesTeam(address)
      ? defs.teams()
      : { teams: [], errors: [] };
  return { teamsDir: defs.teamsDir, load };
}
