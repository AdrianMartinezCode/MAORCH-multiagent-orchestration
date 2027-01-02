import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { CountLiveRunsQuery } from "../../queries/count-live-runs/count-live-runs.query.ts";

/** The runs this process works on, which a restart waits for. */
export interface CountLiveRunsPort
  extends UseCase<CountLiveRunsQuery, number> {}
