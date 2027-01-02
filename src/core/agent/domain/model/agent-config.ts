import { AgentConfigError } from "../../../shared/agent-config.error.ts";
import { commonFields, type ParseCapabilities } from "./agent-fields.ts";
import type { AgentId } from "./agent-id.ts";
import type {
  AgentKind,
  CapabilityUse,
  Effort,
  RunnerName,
  SubagentDef,
} from "./agent-spec.ts";
import type { FieldSpec } from "./field-spec.ts";
import {
  type Fail,
  kindsReading,
  RUNNER_KINDS,
  resolveRunner,
} from "./runner-kind.ts";

/** The `agent.md` frontmatter keys in use (fields in `agent-fields.ts`). Keys no runner kind reads are ignored. */
export type AgentConfig = {
  name?: string;
  /** One line on what the agent does, shown to orchestrators (ADR 0066). */
  description?: string;
  model?: string;
  /** The runner kind (ADR 0081). */
  runner: RunnerName;
  workspace?: string;
  /** Folders a task may name as its workspace (ADR 0073). */
  workspaces: string[];
  canMessage: AgentId[];
  /** Callers that may hand this agent a task; `*` for anyone (ADR 0065). */
  acceptsTasksFrom: string[];
  bash: string[];
  web: boolean;
  /** May read and cancel any task (ADR 0090). */
  managesTasks: boolean;
  /** Unset means a worktree as usual. */
  worktree?: boolean;
  /** Values of the frontmatter keys features add, by key (ADR 0128); unset until one does. */
  fields?: Record<string, unknown>;
  subagents: boolean;
  /** Named subagents in `subagents/` (ADR 0069); implies `subagents`. */
  subagentNames: string[];
  /** The agent's own skills in `skills/` (ADR 0078). */
  skillNames: string[];
  /** The shapes recommended to it, as written (ADR 0221). */
  workflowNames: string[];
  kind: AgentKind;
  effort?: Effort;
  /** Models tried when `model` is unavailable (ADR 0178). */
  fallbackModels?: string[];
  /** Labels a router's rules can match on (ADR 0062). */
  tags: string[];
  /** Most one task for this agent may spend (ADR 0067). */
  maxBudgetUsd?: number;
  /** Most of its tasks working at once; more wait as submitted (ADR 0067). */
  maxConcurrentTasks?: number;
  /** Capabilities with their options (ADR 0100). */
  capabilities: CapabilityUse[];
};

/**
 * Reads the keys in use: the runner kind first, then the common fields and
 * that kind's fields. A key only another kind reads is an error (ADR 0081).
 * `featureFields` are the keys features add (ADR 0128).
 */
export function parseAgentConfig(
  data: unknown,
  file: string,
  parseCapabilities: ParseCapabilities,
  featureFields: ReadonlyMap<string, FieldSpec>,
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
  const features = [...featureFields.values()];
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

/** A subagent's skills are among its agent's; `file` is the subagent's. */
export function checkSubagentSkills(
  def: SubagentDef,
  agentSkills: readonly string[],
  file: string,
): void {
  const unknown = def.skills?.find((s) => !agentSkills.includes(s));
  if (unknown) {
    throw new AgentConfigError(
      file,
      "skills",
      `'${unknown}' is not one of the agent's skills`,
    );
  }
}

const failIn =
  (file: string): Fail =>
  (field, problem) => {
    throw new AgentConfigError(file, field, problem);
  };
