import type { UseCase } from "../../../shared/use-case.ts";
import type { ThreadSummary } from "../../domain/model/thread.ts";
import type { ListThreadsQuery } from "../../queries/list-threads/list-threads.query.ts";

/** Threads, most recently active first. */
export interface ListThreadsPort
  extends UseCase<ListThreadsQuery, ThreadSummary[]> {}
