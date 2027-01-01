import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { SelfMeasures } from "../../domain/model/self-measures.ts";
import type { GetSelfMeasuresQuery } from "../../queries/get-self-measures/get-self-measures.query.ts";

/** How the evals team is doing (ADR 0162 §7). */
export interface GetSelfMeasuresPort
  extends UseCase<GetSelfMeasuresQuery, SelfMeasures> {}
