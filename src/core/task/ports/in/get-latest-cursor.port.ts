import type { UseCase } from "../../../shared/use-case.ts";
import type { GetLatestCursorQuery } from "../../queries/get-latest-cursor/get-latest-cursor.query.ts";

/** The store-wide cursor of the latest task event: where a feed starts at "now". */
export interface GetLatestCursorPort
  extends UseCase<GetLatestCursorQuery, number> {}
