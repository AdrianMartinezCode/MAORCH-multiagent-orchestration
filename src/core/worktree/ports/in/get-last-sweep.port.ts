import type { UseCase } from "../../../shared/use-case.ts";
import type { SweepEntry } from "../../domain/model/sweep-report.ts";
import type { GetLastSweepQuery } from "../../queries/get-last-sweep/get-last-sweep.query.ts";

export interface GetLastSweepPort
  extends UseCase<GetLastSweepQuery, Promise<SweepEntry[]>> {}
