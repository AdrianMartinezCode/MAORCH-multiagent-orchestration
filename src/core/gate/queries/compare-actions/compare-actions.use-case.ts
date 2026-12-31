import {
  checkMatrixSize,
  type Matrix,
} from "../../domain/model/explanation.ts";
import type { CompareActionsPort } from "../../ports/in/compare-actions.port.ts";
import type { ExplainedActionPolicy } from "../../ports/out/explained-action.policy.ts";
import type { RuleReader } from "../../ports/out/rule.reader.ts";
import type { CompareActionsQuery } from "./compare-actions.query.ts";

export class CompareActionsUseCase implements CompareActionsPort {
  constructor(
    private readonly explained: Pick<ExplainedActionPolicy, "compare">,
    private readonly rules: Pick<RuleReader, "agentIds">,
  ) {}

  execute({ request }: CompareActionsQuery): Matrix {
    const agents = request.agents ?? this.rules.agentIds();
    checkMatrixSize(agents, request.actions);
    return this.explained.compare({ ...request, agents });
  }
}
