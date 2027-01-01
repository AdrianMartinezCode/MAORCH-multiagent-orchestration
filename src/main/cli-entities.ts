// What a command of the CLI reads from disk: core's agents and the plugins'.
import type { MainIO } from "../adapters/in/cli/command-context.ts";
import { corePluginRoot } from "../core/plugin/domain/model/plugin-root.ts";
import { entityDeps } from "./deps.ts";
import {
  pluginRootModule,
  registryFileFor,
  registryRoots,
} from "./plugin-root.module.ts";

/**
 * The agents, teams and workflows of `agentsDir` and the registry's plugins too, read when a
 * command asks, so `send audio.mixer` works as it does on the server (ADR 0154).
 * An unreadable registry loads no plugins and warns once, so core still works,
 * as on the server.
 */
export function entitiesOf(
  agentsDir: string,
  db: string,
  io: MainIO,
  memoryDir?: string,
) {
  const { listLoadableRoots } = pluginRootModule({
    file: registryFileFor(db),
    serverRoot: corePluginRoot(agentsDir).serverRoot,
  });
  const roots = registryRoots({
    listLoadableRoots,
    warn: (line) => io.err(line),
  });
  // The one instance, which the features are given too.
  return { ...entityDeps(agentsDir, roots, memoryDir), listLoadableRoots };
}
