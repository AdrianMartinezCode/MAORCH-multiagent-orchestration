import type { Clock } from "../../../../ports/clock.ts";
import { DecisionNotFoundError } from "../../domain/errors/decision-not-found.error.ts";
import { DecisionWithoutActionError } from "../../domain/errors/decision-without-action.error.ts";
import type { Explanation } from "../../domain/model/explanation.ts";
import { changedRulesFiles } from "../../domain/model/rule-entity.ts";
import type { ReevaluateDecisionPort } from "../../ports/in/reevaluate-decision.port.ts";
import type { DecisionReader } from "../../ports/out/decision.reader.ts";
import type { ExplainedActionPolicy } from "../../ports/out/explained-action.policy.ts";
import type { RuleReader } from "../../ports/out/rule.reader.ts";
import type { ReevaluateDecisionQuery } from "./reevaluate-decision.query.ts";

export class ReevaluateDecisionUseCase implements ReevaluateDecisionPort {
  constructor(
    private readonly decisions: Pick<DecisionReader, "find" | "rulesFiles">,
    private readonly explained: Pick<ExplainedActionPolicy, "explain">,
    private readonly rules: Pick<RuleReader, "version">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ id }: ReevaluateDecisionQuery): Explanation {
    const decision = this.decisions.find(id);
    if (!decision) throw new DecisionNotFoundError(id);
    if (decision.term === null) throw new DecisionWithoutActionError();
    const result = this.explained.explain({
      agent: decision.agent,
      action: decision.term,
      facts: decision.facts,
    });
    const { hash, files } = this.rules.version();
    const before = decision.rulesVersion
      ? this.decisions.rulesFiles(decision.rulesVersion)
      : null;
    return {
      ...result,
      trace: { ...result.trace, decisionId: decision.id },
      reEvaluation: {
        at: new Date(this.clock.now()).toISOString(),
        rulesVersion: hash,
        originalRulesVersion: decision.rulesVersion,
        changedFiles: changedRulesFiles(before, files),
        storedFacts: decision.facts,
        sameResult:
          result.decision === decision.decision &&
          result.rule === decision.rule,
      },
    };
  }
}
