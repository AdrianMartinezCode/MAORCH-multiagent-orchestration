// What is different in an outside plugin's agent (ADR 0154).
import { AgentConfigError } from "../../../shared/agent-config.error.ts";
import type { AgentConfig } from "./agent-config.ts";
import type { Field } from "./agent-fields.ts";
import { RUNNER_KINDS, worksInFolder } from "./runner-kind.ts";

/** The keys of `fields` a plugin agent may not set, in their order. */
export const coreOnlyKeys = (fields: readonly Field[]): string[] =>
  fields.filter((f) => f.coreOnly).map((f) => f.key);

/**
 * Throws for a `coreOnly` key of `fields` that is set (the first in their
 * order), then for the `devserver` capability.
 */
export function checkPluginKeys(
  config: AgentConfig,
  file: string,
  plugin: string,
  fields: readonly Field[],
): void {
  for (const field of fields) {
    if (field.coreOnly && field.isSet(config)) {
      throw new AgentConfigError(
        file,
        field.key,
        `is not allowed in plugin '${plugin}': it acts on the whole server`,
      );
    }
  }
  if (config.capabilities.some((c) => c.name === "devserver")) {
    throw new AgentConfigError(
      file,
      "capabilities",
      `devserver is not allowed in plugin '${plugin}': its command is not pinned by the trust hash`,
    );
  }
}

/** The `workspace` of a plugin agent that works in a folder and names none: the plugin's repo. */
export function pluginDefaultWorkspace(
  config: AgentConfig,
): string | undefined {
  return worksInFolder(RUNNER_KINDS[config.runner].route) &&
    !config.workspace &&
    config.workspaces.length === 0
    ? "."
    : undefined;
}
