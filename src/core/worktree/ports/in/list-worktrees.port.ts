import type { UseCase } from "../../../shared/use-case.ts";
import type { ListedInstances } from "../../domain/model/worktree-instance.ts";
import type { ListWorktreesQuery } from "../../queries/list-worktrees/list-worktrees.query.ts";

/**
 * The instance worktrees with the most to show, what each holds and whether its
 * thread has work, and how many there are.
 */
export interface ListWorktreesPort
  extends UseCase<ListWorktreesQuery, Promise<ListedInstances>> {}
