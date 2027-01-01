import type { UseCase } from "../../../shared/use-case.ts";
import type { KindRunStep } from "../../domain/model/workflow-run.ts";
import type { FindRunStepsQuery } from "../../queries/find-run-steps/find-run-steps.query.ts";

/** The step of each open run, by task id. */
export interface FindRunStepsPort
  extends UseCase<FindRunStepsQuery, ReadonlyMap<string, KindRunStep>> {}
