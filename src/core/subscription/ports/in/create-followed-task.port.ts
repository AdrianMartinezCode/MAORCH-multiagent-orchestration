import type { UseCase } from "../../../shared/use-case.ts";
import type { Task } from "../../../task/domain/model/task.ts";
import type { CreateFollowedTaskCommand } from "../../commands/create-followed-task/create-followed-task.command.ts";

/** Creates a task and follows it for the session that asked (ADR 0118). */
export interface CreateFollowedTaskPort
  extends UseCase<CreateFollowedTaskCommand, Promise<Task>> {}
