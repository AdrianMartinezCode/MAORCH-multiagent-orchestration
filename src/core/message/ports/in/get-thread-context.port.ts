import type { ThreadContext } from "../../../gate/domain/model/gate-input.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { GetThreadContextQuery } from "../../queries/get-thread-context/get-thread-context.query.ts";

/** The gate's view of the thread of a message. */
export interface GetThreadContextPort
  extends UseCase<GetThreadContextQuery, ThreadContext> {}
