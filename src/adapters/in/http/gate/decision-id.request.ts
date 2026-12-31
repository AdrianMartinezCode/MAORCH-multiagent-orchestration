// The `:id` of a decision's three routes.
import { z } from "zod";
import { FindDecisionQuery } from "../../../../core/gate/queries/find-decision/find-decision.query.ts";
import { ReadDecisionTraceQuery } from "../../../../core/gate/queries/read-decision-trace/read-decision-trace.query.ts";
import { ReevaluateDecisionQuery } from "../../../../core/gate/queries/reevaluate-decision/reevaluate-decision.query.ts";
import { noSuchDecision } from "./gate-error.response.ts";

/** Whether `text` is a whole number from 1. */
export const isWholeNumber = (text: string): boolean =>
  /^\d+$/.test(text) && Number.isSafeInteger(Number(text)) && Number(text) >= 1;

const schema = z.string().refine(isWholeNumber).transform(Number);

export class DecisionIdRequest {
  private constructor(private readonly id: number) {}

  static parse(id: string): DecisionIdRequest {
    const parsed = schema.safeParse(id);
    if (!parsed.success) throw noSuchDecision();
    return new DecisionIdRequest(parsed.data);
  }

  toFindQuery(): FindDecisionQuery {
    return new FindDecisionQuery(this.id);
  }

  toTraceQuery(): ReadDecisionTraceQuery {
    return new ReadDecisionTraceQuery(this.id);
  }

  toReevaluateQuery(): ReevaluateDecisionQuery {
    return new ReevaluateDecisionQuery(this.id);
  }
}
