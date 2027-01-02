import type { UseCase } from "../../../shared/use-case.ts";
import type { CancelTaskCommand } from "../../commands/cancel-task/cancel-task.command.ts";
import type { Task } from "../../domain/model/task.ts";

export interface CancelTaskPort
  extends UseCase<CancelTaskCommand, Promise<Task>> {}
