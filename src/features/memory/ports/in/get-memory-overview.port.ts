import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { MemoryOverview } from "../../domain/model/memory-overview.ts";
import type { GetMemoryOverviewQuery } from "../../queries/get-memory-overview/get-memory-overview.query.ts";

export interface GetMemoryOverviewPort
  extends UseCase<GetMemoryOverviewQuery, MemoryOverview> {}
