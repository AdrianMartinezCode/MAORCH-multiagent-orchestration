import { DomainError } from "../../../shared/domain.error.ts";
import { Task } from "../../domain/model/task.ts";
import type { CheckThreadEndedPort } from "../../ports/in/check-thread-ended.port.ts";
import type { CheckThreadVisiblePort } from "../../ports/in/check-thread-visible.port.ts";
import type { GetTaskPort } from "../../ports/in/get-task.port.ts";
import { CheckThreadEndedQuery } from "../check-thread-ended/check-thread-ended.query.ts";
import { GetTaskQuery } from "../get-task/get-task.query.ts";
import type { CheckThreadVisibleQuery } from "./check-thread-visible.query.ts";

export class CheckThreadVisibleUseCase implements CheckThreadVisiblePort {
  constructor(
    private readonly checkThreadEnded: CheckThreadEndedPort,
    private readonly getTask: GetTaskPort,
  ) {}

  execute({ caller, thread }: CheckThreadVisibleQuery): boolean {
    const id = Task.idOf(thread);
    if (!id) return false;
    if (this.checkThreadEnded.execute(new CheckThreadEndedQuery(thread))) {
      return false;
    }
    try {
      this.getTask.execute(new GetTaskQuery(caller, id, 0));
      return true;
    } catch (e) {
      if (e instanceof DomainError) return false;
      throw e;
    }
  }
}
