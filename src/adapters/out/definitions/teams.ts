// Reads `teams/<id>/team.md` (ADR 0096); the rules are in core/agent/domain/model/team.ts.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  AgentId,
  TeamId,
  TeamRole,
} from "../../../core/agent/domain/model/agent-id.ts";
import {
  checkTeamFolder,
  frontmatterOpen,
  namedInBrokenTeam,
  parseTeam,
  type TeamLoad,
  teamRoles,
  teamsDirFor,
} from "../../../core/agent/domain/model/team.ts";
import {
  describedMembers,
  teamContext,
} from "../../../core/agent/domain/model/team-context.ts";
import type { PluginScope } from "../../../core/plugin/domain/model/plugin-id.ts";
import { AgentConfigError } from "../../../core/shared/agent-config.error.ts";
import { registry } from "../../../features/registry.ts";
import { agentDirOf, agentNamesFor } from "./agent-names.ts";
import { absent, isLoadError, isNoEntry } from "./file-errors.ts";
import { splitFrontmatter } from "./frontmatter.ts";

/**
 * Every valid team, and an error for each folder that is not (missing `teams/` = none).
 * In a plugin (`scope`) a team is `<plugin>.<folder>` and its agents are the plugin's.
 */
export function loadTeams(
  agentsDir: string,
  teamsDir?: string,
  scope?: PluginScope,
): TeamLoad {
  const root = teamsDir ?? teamsDirFor(agentsDir);
  const load: TeamLoad = { teams: [], errors: [] };
  let folders: string[];
  try {
    folders = readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !absent(join(root, e.name, "team.md")))
      .map((e) => e.name)
      .sort();
  } catch (err) {
    if (isNoEntry(err)) return load;
    const error = new AgentConfigError(
      root,
      null,
      `cannot read teams folder: ${(err as Error).message}`,
    );
    load.errors.push(error);
    // Nobody knows who its teams have, so it holds as a team file that names
    // nobody does (ADR 0195).
    load.broken = [{ error, named: [], open: false }];
    return load;
  }
  const agents = agentNamesFor(agentsDir, scope);
  const claimed = new Map<AgentId, TeamId>();
  for (const folder of folders) {
    const dir = join(root, folder);
    const file = join(dir, "team.md");
    let text = "";
    try {
      checkTeamFolder(dir);
      text = readFileSync(file, "utf8");
      const team = parseTeam(
        dir,
        splitFrontmatter(text, file),
        agents,
        claimed,
        scope?.id,
        [...registry.teamFields.values()],
      );
      for (const m of team.members) claimed.set(m, team.id);
      load.teams.push(team);
    } catch (err) {
      const error =
        err instanceof AgentConfigError
          ? err
          : new AgentConfigError(file, null, (err as Error).message);
      load.errors.push(error);
      load.broken ??= [];
      load.broken.push({
        error,
        named: namedInBrokenTeam(text, agents, scope?.id),
        open: frontmatterOpen(text),
      });
    }
  }
  return load;
}

/** The teams of the project that owns `agentsDir`, and the folder they are in. */
export function teamSource(agentsDir: string): {
  teamsDir: string;
  teams(): TeamLoad;
} {
  return {
    teamsDir: teamsDirFor(agentsDir),
    teams: () => loadTeams(agentsDir),
  };
}

/** A member's `description` from its `agent.md`; none when missing or broken. */
function describeFromFile(
  agentsDir: string,
  id: AgentId,
  scope?: PluginScope,
): string | undefined {
  const file = join(agentDirOf(agentsDir, id, scope), "agent.md");
  try {
    if (!existsSync(file)) return undefined;
    const { data } = splitFrontmatter(readFileSync(file, "utf8"), file);
    const text = (data as { description?: unknown } | null)?.description;
    return typeof text === "string" && text.trim() ? text.trim() : undefined;
  } catch (err) {
    // The member's own loader says why.
    if (isLoadError(err)) return undefined;
    throw err;
  }
}

/**
 * The team, role and block of one agent, or undefined: in no team, or its team
 * file is broken. Reads the members' frontmatter only, never their whole spec.
 */
export function teamFields(
  agentsDir: string,
  id: AgentId,
  scope?: PluginScope,
):
  | {
      team: TeamId;
      teamRole: TeamRole;
      teamContext: string;
      workflowNames: string[];
    }
  | undefined {
  const { teams } = loadTeams(agentsDir, undefined, scope);
  const role = teamRoles(teams).get(id);
  const team = teams.find((t) => t.id === role?.team);
  if (!role || !team) return undefined;
  const descriptions = new Map<AgentId, string>();
  for (const member of describedMembers(team, id)) {
    const text = describeFromFile(agentsDir, member, scope);
    if (text !== undefined) descriptions.set(member, text);
  }
  return {
    team: role.team,
    teamRole: role.role,
    teamContext: teamContext(team, id, descriptions),
    workflowNames: team.workflowNames,
  };
}
