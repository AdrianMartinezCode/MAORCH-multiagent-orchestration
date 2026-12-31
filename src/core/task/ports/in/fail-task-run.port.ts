import type { UseCase } from "../../../shared/use-case.ts";
import type { FailTaskRunCommand } from "../../commands/fail-task-run/fail-task-run.command.ts";

/** A turn in a task's thread did not commit. Commits and announces itself. */
export interface FailTaskRunPort extends UseCase<FailTaskRunCommand, void> {}
