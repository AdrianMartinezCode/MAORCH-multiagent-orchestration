import { registry } from "../../features/registry.ts";
import type { AgentConfig } from "../agent/domain/model/agent-config.ts";
import {
  commonFields,
  type ParseCapabilities,
} from "../agent/domain/model/agent-fields.ts";
import {
  type Fail,
  kindsReading,
  RUNNER_KINDS,
  resolveRunner,
} from "../agent/domain/model/runner-kind.ts";
import { AgentConfigError } from "../shared/agent-config.error.ts";

/**
 * Reads the keys in use: the runner kind first, then the common fields and
 * that kind's fields. A key only another kind reads is an error (ADR 0081).
 */
export function parseAgentConfig(
  data: unknown,
  file: string,
  parseCapabilities: ParseCapabilities,
): AgentConfig {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new AgentConfigError(
      file,
      null,
      "frontmatter must be a YAML mapping",
    );
  }
  const raw = data as Record<string, unknown>;
  const fail = failIn(file);
  const kind = resolveRunner(raw, fail);
  const config: AgentConfig = {
    runner: kind.name,
    canMessage: [],
    acceptsTasksFrom: [],
    workspaces: [],
    bash: [],
    web: false,
    managesTasks: false,
    subagents: false,
    subagentNames: [],
    skillNames: [],
    workflowNames: [],
    kind: "static",
    tags: [],
    capabilities: [],
  };
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined || value === null) continue;
    const readers = kindsReading(key);
    if (readers.length > 0 && !readers.includes(kind.name)) {
      fail(key, `is read by runner ${readers.join(", ")}, not ${kind.name}`);
    }
  }
  const features = [...registry.fields.values()];
  for (const field of [...commonFields(features), ...kind.fields]) {
    const value = raw[field.key];
    if (value === undefined) continue;
    field.read(value, config, (problem) => fail(field.key, problem), {
      parseCapabilities,
    });
  }
  return config;
}

/** The runner kind's checks across fields; run after the model override. */
export function checkAgentConfig(config: AgentConfig, file: string): void {
  RUNNER_KINDS[config.runner].check(config, failIn(file));
}

const failIn =
  (file: string): Fail =>
  (field, problem) => {
    throw new AgentConfigError(file, field, problem);
  };
