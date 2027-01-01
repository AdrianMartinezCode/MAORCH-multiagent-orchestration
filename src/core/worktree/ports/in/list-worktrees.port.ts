import type { UseCase } from "../../../shared/use-case.ts";
import type { WorktreeInstance } from "../../domain/model/worktree-instance.ts";
import type { ListWorktreesQuery } from "../../queries/list-worktrees/list-worktrees.query.ts";

/** Every instance worktree, with what it holds and whether its thread has work. */
export interface ListWorktreesPort
  extends UseCase<ListWorktreesQuery, WorktreeInstance[]> {}
