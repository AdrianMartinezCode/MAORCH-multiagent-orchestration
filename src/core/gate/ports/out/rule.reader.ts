import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type {
  Affected,
  Entity,
  EntitySummary,
  RulesVersion,
} from "../../domain/model/rule-entity.ts";

/** The rules as loaded (ADR 0153). Reading throws `RulesLoadError` while they do not load. */
export interface RuleReader {
  version(): RulesVersion;
  entities(): EntitySummary[];
  entity(id: string): Entity | null;
  /** Agents a rule (by `rule` name, or `pred` as `name/arity`) applies to; null when no clause is found. */
  affected(query: { rule?: string; pred?: string }): Affected | null;
  /** The agents the rules know. */
  agentIds(): AgentId[];
}
