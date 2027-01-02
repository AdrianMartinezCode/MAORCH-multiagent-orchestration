import type { UseCase } from "../../../shared/use-case.ts";
import type { ChangeTasksCommand } from "../../commands/change-tasks/change-tasks.command.ts";

/** Applies the changes in one transaction and announces what they queued and cancelled. */
export interface ChangeTasksPort extends UseCase<ChangeTasksCommand, void> {}
