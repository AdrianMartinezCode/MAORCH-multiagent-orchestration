import type { UseCase } from "../../../shared/use-case.ts";
import type { SweepWorktreesCommand } from "../../commands/sweep-worktrees/sweep-worktrees.command.ts";
import type { SweepReport } from "../../domain/model/sweep-report.ts";

export interface SweepWorktreesPort
  extends UseCase<SweepWorktreesCommand, Promise<SweepReport>> {}
