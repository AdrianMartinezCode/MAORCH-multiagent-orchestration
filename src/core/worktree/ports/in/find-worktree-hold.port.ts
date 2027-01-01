import type { UseCase } from "../../../shared/use-case.ts";
import type { HoldOf } from "../../domain/model/worktree-hold.ts";
import type { FindWorktreeHoldQuery } from "../../queries/find-worktree-hold/find-worktree-hold.query.ts";

/**
 * Reads the holds of items; the whole tree of a task counts. The open tasks and
 * each tree are read once for the check it returns, messages on every call.
 */
export interface FindWorktreeHoldPort
  extends UseCase<FindWorktreeHoldQuery, HoldOf> {}
