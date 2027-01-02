import type { UseCase } from "../../../shared/use-case.ts";
import type { Task } from "../../domain/model/task.ts";
import type { FindTaskChainQuery } from "../../queries/find-task-chain/find-task-chain.query.ts";

/** The task, then those above it; empty when unknown. Whoever asks, so the caller checks access. */
export interface FindTaskChainPort
  extends UseCase<FindTaskChainQuery, Task[]> {}
