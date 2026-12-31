// Addresses: `team:<id>` names a team wherever an agent id is accepted, and
// resolves to the team's lead before the gate sees anything (ADR 0096).
import { join } from "node:path";
import type { Action } from "../../../domain/action.ts";
import type { AgentId, TeamId } from "./agent-id.ts";
import type { TeamLoad } from "./team.ts";

export const TEAM_PREFIX = "team:";

export type Target = { agent: AgentId; team?: TeamId };

/** The teams an address resolves over, already loaded. */
export type Teams = {
  /** The `teams/` folder, to tell which load error belongs to which team. */
  readonly teamsDir: string;
  readonly load: TeamLoad;
};

export const namesTeam = (address: string) => address.startsWith(TEAM_PREFIX);

/** The address an action names (`send_message.to`, `create_task.agent`), if any. */
export function addressOf(action: Action): string | undefined {
  if (action.kind === "send_message") return action.to;
  return action.kind === "create_task" ? action.agent : undefined;
}

/** `team:<id>` becomes that team's lead; any other string is returned as the agent id, unchecked. */
export function resolveTarget(
  { teamsDir, load }: Teams,
  target: string,
): Target | { error: string } {
  if (!namesTeam(target)) return { agent: target };
  const id = target.slice(TEAM_PREFIX.length);
  const { teams, errors } = load;
  const team = teams.find((t) => t.id === id);
  if (team) return { agent: team.lead, team: id };
  const folder = join(teamsDir, id);
  const broken = id
    ? errors.find((e) => e.file.startsWith(`${folder}/`))
    : undefined;
  return {
    error: `unknown team '${id}'${broken ? ` (${broken.message})` : ""}`,
  };
}

/**
 * `action` sent to `target`, what its address resolved to: unchanged unless that
 * address named a team.
 */
export function addressedTo(action: Action, { agent, team }: Target): Action {
  if (!team) return action;
  if (action.kind === "send_message") return { ...action, to: agent };
  return action.kind === "create_task" ? { ...action, agent } : action;
}

/** Rewrites `send_message.to` or `create_task.agent` when it is `team:<id>`; other actions pass through. */
export function resolveAction(
  teams: Teams,
  action: Action,
): { action: Action; team?: TeamId } | { error: string } {
  const address = addressOf(action);
  if (address === undefined) return { action };
  const target = resolveTarget(teams, address);
  if ("error" in target) return target;
  if (!target.team) return { action };
  return { action: addressedTo(action, target), team: target.team };
}
