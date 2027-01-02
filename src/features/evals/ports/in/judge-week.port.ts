import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { JudgeWeekCommand } from "../../commands/judge-week/judge-week.command.ts";

/** One step of the weekly judging (ADR 0227): at most one item. */
export interface JudgeWeekPort
  extends UseCase<JudgeWeekCommand, Promise<void>> {}
