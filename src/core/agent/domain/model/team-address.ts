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

/** Rewrites `send_message.to` or `create_task.agent` when it is `team:<id>`; other actions pass through. */
export function resolveAction(
  teams: Teams,
  action: Action,
): { action: Action; team?: TeamId } | { error: string } {
  if (action.kind !== "send_message" && action.kind !== "create_task") {
    return { action };
  }
  const target = resolveTarget(
    teams,
    action.kind === "send_message" ? action.to : action.agent,
  );
  if ("error" in target) return target;
  if (!target.team) return { action };
  return {
    action:
      action.kind === "send_message"
        ? { ...action, to: target.agent }
        : { ...action, agent: target.agent },
    team: target.team,
  };
}
