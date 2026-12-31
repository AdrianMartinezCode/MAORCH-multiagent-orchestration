import type { UseCase } from "../../../shared/use-case.ts";
import type { CreateTaskCommand } from "../../commands/create-task/create-task.command.ts";
import type { Task } from "../../domain/model/task.ts";

export interface CreateTaskPort
  extends UseCase<CreateTaskCommand, Promise<Task>> {}
