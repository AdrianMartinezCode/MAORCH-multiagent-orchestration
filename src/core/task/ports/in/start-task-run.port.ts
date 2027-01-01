import type { UseCase } from "../../../shared/use-case.ts";
import type { StartTaskRunCommand } from "../../commands/start-task-run/start-task-run.command.ts";

/** A turn in a task's thread starts. */
export interface StartTaskRunPort extends UseCase<StartTaskRunCommand, void> {}
