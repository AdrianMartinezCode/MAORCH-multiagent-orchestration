import type { Clock } from "../../../../ports/clock.ts";
import { ruleName } from "../../domain/model/gate-result.ts";
import type { Affected } from "../../domain/model/rule-entity.ts";
import type { FindAffectedAgentsPort } from "../../ports/in/find-affected-agents.port.ts";
import type { DecisionReader } from "../../ports/out/decision.reader.ts";
import type { RuleReader } from "../../ports/out/rule.reader.ts";
import type { FindAffectedAgentsQuery } from "./find-affected-agents.query.ts";

const CHANGES_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export class FindAffectedAgentsUseCase implements FindAffectedAgentsPort {
  constructor(
    private readonly rules: Pick<RuleReader, "affected">,
    private readonly decisions: Pick<DecisionReader, "changedBy">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ target }: FindAffectedAgentsQuery): Affected | null {
    const found = this.rules.affected(target);
    if (!found || target.rule === undefined) return found;
    const changed = this.decisions.changedBy(
      ruleName(target.rule),
      new Date(this.clock.now() - CHANGES_WINDOW_MS).toISOString(),
    );
    return {
      ...found,
      agents: found.agents.map((agent) => ({
        ...agent,
        changed7d: changed[agent.id] ?? {},
      })),
    };
  }
}
