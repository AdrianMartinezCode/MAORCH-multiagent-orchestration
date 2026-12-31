// The memory overview for the server's agents and the tasks it knows
// (ADR 0151); shared by `GET /api/memory` and `pnpm cli memory --projects`.
import { resolve } from "node:path";
import { defaultMemoryRoot } from "../../../../../adapters/out/definitions/memory-root.ts";
import type { AgentListing } from "../../../../../core/agent/domain/model/agent-listing.ts";
import type { Repositories } from "../../../../../ports/store/store.ts";
import { knownRepos } from "../../../app/import.ts";
import { type MemoryOverview, memoryOverview } from "../../../app/overview.ts";

export function loadOverview(
  /** Core and plugin agents: a plugin agent's notes show under its qualified id (ADR 0158). */
  agents: AgentListing[],
  memoryRoot: string | undefined,
  store: Pick<Repositories, "tasks">,
): MemoryOverview {
  return memoryOverview({
    root: resolve(memoryRoot ?? defaultMemoryRoot()),
    agents: agents.map((a) => ({
      id: a.id,
      dir: a.dir,
    })),
    // A plugin agent's workspace names no repo here.
    repos: knownRepos(
      store,
      agents.flatMap((a) =>
        a.pluginId === undefined && a.spec ? [a.spec] : [],
      ),
    ),
  });
}
