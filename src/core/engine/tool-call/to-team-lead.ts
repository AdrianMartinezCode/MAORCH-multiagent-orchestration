import { UnknownTeamError } from "../../agent/domain/errors/unknown-team.error.ts";
import type { TeamId } from "../../agent/domain/model/agent-id.ts";
import {
  addressedTo,
  addressOf,
  type Target,
} from "../../agent/domain/model/team-address.ts";
import type { ResolveAddressPort } from "../../agent/ports/in/resolve-address.port.ts";
import { ResolveAddressQuery } from "../../agent/queries/resolve-address/resolve-address.query.ts";
import type { Action } from "../../gate/domain/model/action.ts";

/**
 * `team:<id>` becomes the team's lead (ADR 0096), and the team is kept. An
 * unknown team is the call's error.
 */
export function toTeamLead(
  action: Action,
  resolveAddress: ResolveAddressPort,
): { action: Action; team?: TeamId } | { error: string } {
  const address = addressOf(action);
  if (address === undefined) return { action };
  let target: Target;
  try {
    target = resolveAddress.execute(new ResolveAddressQuery(address));
  } catch (e) {
    if (!(e instanceof UnknownTeamError)) throw e;
    return { error: e.message };
  }
  return {
    action: addressedTo(action, target),
    ...(target.team && { team: target.team }),
  };
}
