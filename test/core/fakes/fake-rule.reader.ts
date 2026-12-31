import type {
  Affected,
  Entity,
  EntitySummary,
  RulesVersion,
} from "../../../src/core/gate/domain/model/rule-entity.ts";
import type { RuleReader } from "../../../src/core/gate/ports/out/rule.reader.ts";

export class FakeRuleReader implements RuleReader {
  current: RulesVersion = { hash: "v1", files: {} };
  all: Entity[] = [];
  found: Affected | null = null;
  ids: string[] = [];
  versionReads = 0;
  readonly affectedQueries: { rule?: string; pred?: string }[] = [];

  version(): RulesVersion {
    this.versionReads += 1;
    return this.current;
  }

  entities(): EntitySummary[] {
    return this.all.map(({ id, kind, label, clauseCount }) => ({
      id,
      kind,
      label,
      clauseCount,
    }));
  }

  entity(id: string): Entity | null {
    return this.all.find((e) => e.id === id) ?? null;
  }

  affected(query: { rule?: string; pred?: string }): Affected | null {
    this.affectedQueries.push(query);
    return this.found;
  }

  agentIds(): string[] {
    return this.ids;
  }
}
