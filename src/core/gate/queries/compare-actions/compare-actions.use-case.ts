import type { Matrix } from "../../domain/model/explanation.ts";
import type { CompareActionsPort } from "../../ports/in/compare-actions.port.ts";
import type { ExplainedActionPolicy } from "../../ports/out/explained-action.policy.ts";
import type { CompareActionsQuery } from "./compare-actions.query.ts";

export class CompareActionsUseCase implements CompareActionsPort {
  constructor(
    private readonly explained: Pick<ExplainedActionPolicy, "compare">,
  ) {}

  execute({ request }: CompareActionsQuery): Matrix {
    return this.explained.compare(request);
  }
}
