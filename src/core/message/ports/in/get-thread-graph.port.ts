import type { UseCase } from "../../../shared/use-case.ts";
import type { ThreadGraph } from "../../domain/model/thread-graph.ts";
import type { GetThreadGraphQuery } from "../../queries/get-thread-graph/get-thread-graph.query.ts";

/** A thread's subconversations and subagents (ADR 0043). */
export interface GetThreadGraphPort
  extends UseCase<GetThreadGraphQuery, ThreadGraph> {}
