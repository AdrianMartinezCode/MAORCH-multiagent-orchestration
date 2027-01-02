import {
  type QuietQuestion,
  quietQuestion,
} from "../../domain/model/task-event.ts";
import type { FindQuietQuestionPort } from "../../ports/in/find-quiet-question.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { FindQuietQuestionQuery } from "./find-quiet-question.query.ts";

export class FindQuietQuestionUseCase implements FindQuietQuestionPort {
  constructor(private readonly tasks: Pick<TaskRepository, "eventsOfType">) {}

  execute({ taskId }: FindQuietQuestionQuery): QuietQuestion | null {
    return quietQuestion(
      this.tasks.eventsOfType(taskId, "task.state"),
      this.tasks.eventsOfType(taskId, "message"),
    );
  }
}
