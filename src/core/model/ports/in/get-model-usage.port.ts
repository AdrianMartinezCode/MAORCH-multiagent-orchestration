import type { UseCase } from "../../../shared/use-case.ts";
import type { ModelUsage } from "../../domain/model/model-usage.ts";
import type { GetModelUsageQuery } from "../../queries/get-model-usage/get-model-usage.query.ts";

/** The catalog, and each agent that names a model with the kind of that name. */
export interface GetModelUsagePort
  extends UseCase<GetModelUsageQuery, ModelUsage> {}
