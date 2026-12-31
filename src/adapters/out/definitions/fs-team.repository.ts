import type { TeamLoad } from "../../../core/agent/domain/model/team.ts";
import type { TeamRepository } from "../../../core/agent/ports/out/team.repository.ts";
import type { PluginRoots } from "../../../core/plugin/domain/model/plugin-root.ts";
import { scopeOf } from "./agent-names.ts";
import { loadPlugins } from "./plugins.ts";
import { loadTeams, teamSource } from "./teams.ts";

/** The teams of the project that owns `agentsDir`, then of each plugin. */
export class FsTeamRepository implements TeamRepository {
  readonly dir: string;
  private readonly core: ReturnType<typeof teamSource>;

  constructor(
    private readonly agentsDir: string,
    private readonly pluginRoots: PluginRoots = [],
  ) {
    this.core = teamSource(agentsDir);
    this.dir = this.core.teamsDir;
  }

  all(): TeamLoad {
    const loads = [
      this.core.teams(),
      ...loadPlugins(this.pluginRoots).plugins.map((p) =>
        loadTeams(p.agentsDir, undefined, scopeOf(p, this.agentsDir)),
      ),
    ];
    return {
      teams: loads.flatMap((l) => l.teams),
      errors: loads.flatMap((l) => l.errors),
    };
  }
}
