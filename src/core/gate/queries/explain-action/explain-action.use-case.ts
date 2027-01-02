import type { Explanation } from "../../domain/model/explanation.ts";
import type { ExplainActionPort } from "../../ports/in/explain-action.port.ts";
import type { ExplainedActionPolicy } from "../../ports/out/explained-action.policy.ts";
import type { ExplainActionQuery } from "./explain-action.query.ts";

export class ExplainActionUseCase implements ExplainActionPort {
  constructor(
    private readonly explained: Pick<ExplainedActionPolicy, "explain">,
  ) {}

  execute({ request }: ExplainActionQuery): Explanation {
    return this.explained.explain(request);
  }
}
