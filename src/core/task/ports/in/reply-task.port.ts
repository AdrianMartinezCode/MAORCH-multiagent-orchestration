import type { UseCase } from "../../../shared/use-case.ts";
import type { ReplyTaskCommand } from "../../commands/reply-task/reply-task.command.ts";
import type { Task } from "../../domain/model/task.ts";

export interface ReplyTaskPort
  extends UseCase<ReplyTaskCommand, Promise<Task>> {}
