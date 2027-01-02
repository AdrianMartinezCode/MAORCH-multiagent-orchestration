import { UnreadableShapeError } from "../../../domain/errors/unreadable-shape.error.ts";
import type { ShapeVersionRef } from "../../../domain/model/shape.ts";
import type { NodeTaskGateway } from "../../../ports/out/node-task.gateway.ts";
import type { RunContextReader } from "../../../ports/out/run-context.reader.ts";
import type { ShapeRepository } from "../../../ports/out/shape.repository.ts";
import type { StepQuestionGateway } from "../../../ports/out/step-question.gateway.ts";

export class CoreRunContextReader implements RunContextReader {
  constructor(
    private readonly shapes: Pick<ShapeRepository, "get">,
    private readonly nodeTasks: Pick<NodeTaskGateway, "state">,
    private readonly questions: Pick<StepQuestionGateway, "askedOf">,
  ) {}

  workflow({ id, version }: ShapeVersionRef): string {
    try {
      return this.shapes.get(id, version)?.name ?? id;
    } catch (e) {
      if (e instanceof UnreadableShapeError) return id;
      throw e;
    }
  }

  task(taskId: string) {
    return this.nodeTasks.state(taskId);
  }

  costUsd(taskId: string): number | undefined {
    return this.nodeTasks.state(taskId)?.costUsd;
  }

  askedOf(questionId: string): "human" | "caller" {
    return this.questions.askedOf(questionId);
  }
}
