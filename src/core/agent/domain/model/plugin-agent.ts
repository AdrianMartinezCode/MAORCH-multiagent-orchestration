// What is different in an outside plugin's agent (ADR 0154).
import { AgentConfigError } from "../../../shared/agent-config.error.ts";
import type { AgentConfig } from "./agent-config.ts";
import { RUNNER_KINDS, worksInFolder } from "./runner-kind.ts";

/** Keys a plugin agent may not set: they act on the whole server, not the plugin's repo. */
const SERVER_WIDE: readonly [string, (c: AgentConfig) => boolean][] = [
  ["manages_tasks", (c) => c.managesTasks],
  ["handles_feedback", (c) => Boolean(c.fields?.handlesFeedback)],
  ["claude_memory", (c) => c.fields?.claudeMemory !== undefined],
  ["manages_plugins", (c) => Boolean(c.fields?.managesPlugins)],
  ["judges_evals", (c) => Boolean(c.fields?.judgesEvals)],
  ["runs_evals", (c) => c.fields?.runsEvals !== undefined],
  ["labels_evals", (c) => Boolean(c.fields?.labelsEvals)],
];

/** Throws for a server-wide key, then for the `devserver` capability. */
export function checkPluginKeys(
  config: AgentConfig,
  file: string,
  plugin: string,
): void {
  for (const [field, isSet] of SERVER_WIDE) {
    if (isSet(config)) {
      throw new AgentConfigError(
        file,
        field,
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
