import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { RunRecord } from "../../domain/model/run-record.ts";
import type { GetRunQuery } from "../../queries/get-run/get-run.query.ts";

/**
 * The whole record of a run. Throws `RunNotFoundError` for no such run, and
 * for one the asker may not see.
 */
export interface GetRunPort extends UseCase<GetRunQuery, RunRecord> {}
