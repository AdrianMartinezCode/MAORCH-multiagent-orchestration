import type { UseCase } from "../../../shared/use-case.ts";
import type { ReadTaskFeedQuery } from "../../queries/read-task-feed/read-task-feed.query.ts";

/** Milestone lines for the caller after a store-wide cursor, and the next cursor. */
export interface ReadTaskFeedPort
  extends UseCase<ReadTaskFeedQuery, { lines: string[]; cursor: number }> {}
