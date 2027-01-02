import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { MoveWorktreeNotesCommand } from "../../commands/move-worktree-notes/move-worktree-notes.command.ts";
import type { MovePlan } from "../../domain/model/worktree-move.ts";

/** What moved, or would, per agent and repo, and the folders left where they are. */
export interface MoveWorktreeNotesPort
  extends UseCase<MoveWorktreeNotesCommand, MovePlan> {}
