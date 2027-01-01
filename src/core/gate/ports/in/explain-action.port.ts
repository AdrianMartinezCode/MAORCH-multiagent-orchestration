import type { UseCase } from "../../../shared/use-case.ts";
import type { Explanation } from "../../domain/model/explanation.ts";
import type { ExplainActionQuery } from "../../queries/explain-action/explain-action.query.ts";

/** What the rules of now answer for an action nobody asked for. */
export interface ExplainActionPort
  extends UseCase<ExplainActionQuery, Explanation> {}
