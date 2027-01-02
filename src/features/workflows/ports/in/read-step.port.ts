import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ReadStepQuery } from "../../queries/read-step/read-step.query.ts";

/** The answer in parts that each fit a tool result. */
export interface ReadStepPort
  extends UseCase<ReadStepQuery, readonly string[]> {}
