import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { AgentRepository } from "../../../core/agent/ports/out/agent.repository.ts";
import type { AgentFolderReader } from "../../../core/agent/ports/out/agent-folder.reader.ts";
import type { PluginRoots } from "../../../core/plugin/domain/model/plugin-root.ts";
import { AgentConfigError } from "../../../core/shared/agent-config.error.ts";
import { loadAllAgents, loadAllSpecs, specsAt } from "./agents.ts";
import { definitionFolders } from "./definition-folders.ts";
import { FsAgentFolderReader } from "./fs-agent-folder.reader.ts";

/** The agents of `agentsDir` and of every plugin root, read from their folders. */
export class FsAgentRepository implements AgentRepository {
  private readonly where: ReturnType<typeof definitionFolders>;

  /**
   * `memoryRoot` is where the agents of `folders()` find their notes. `find` and
   * `all` load with the default one.
   */
  constructor(
    private readonly agentsDir: string,
    private readonly pluginRoots: PluginRoots = [],
    private readonly memoryRoot?: string,
  ) {
    this.where = definitionFolders(agentsDir, pluginRoots);
  }

  has(id: AgentId): boolean {
    return this.where.locate(id) !== undefined;
  }

  find(id: AgentId): AgentSpec | null {
    const found = this.where.locate(id);
    if (!found) return null;
    try {
      return new FsAgentFolderReader({
        dir: found.dir,
        ...(found.plugin &&
          found.scope && { root: found.plugin.root, plugin: found.scope }),
      }).load();
    } catch (err) {
      if (!(err instanceof AgentConfigError)) throw err;
      return null;
    }
  }

  all(workspace?: string): AgentSpec[] {
    const all = loadAllSpecs(this.agentsDir, this.pluginRoots);
    return workspace === undefined ? all : specsAt(all, workspace);
  }

  folders(): AgentFolderReader[] {
    return loadAllAgents(this.agentsDir, this.pluginRoots, this.memoryRoot);
  }
}
