import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { RunList } from "../../domain/model/run-record.ts";
import type { ListRunsQuery } from "../../queries/list-runs/list-runs.query.ts";

/** Only the runs that the asker may see; the others are not counted either. */
export interface ListRunsPort extends UseCase<ListRunsQuery, RunList> {}
