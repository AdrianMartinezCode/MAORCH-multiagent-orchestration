// Stores the caller's feedback on a finished task (replacing its earlier one)
// and starts its triage when it asks for something (ADR 0126).

import type { ListAgentSpecsPort } from "../../../../core/agent/ports/in/list-agent-specs.port.ts";
import { ListAgentSpecsQuery } from "../../../../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import type { Caller } from "../../../../core/shared/caller.ts";
import { DomainError } from "../../../../core/shared/domain.error.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { CancelTaskCommand } from "../../../../core/task/commands/cancel-task/cancel-task.command.ts";
import { CreateTaskCommand } from "../../../../core/task/commands/create-task/create-task.command.ts";
import { RecordTaskEventCommand } from "../../../../core/task/commands/record-task-event/record-task-event.command.ts";
import { TaskNotFoundError } from "../../../../core/task/domain/errors/task-not-found.error.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { CancelTaskPort } from "../../../../core/task/ports/in/cancel-task.port.ts";
import type { CreateTaskPort } from "../../../../core/task/ports/in/create-task.port.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import type { GetTaskPort } from "../../../../core/task/ports/in/get-task.port.ts";
import type { RecordTaskEventPort } from "../../../../core/task/ports/in/record-task-event.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { GetTaskQuery } from "../../../../core/task/queries/get-task/get-task.query.ts";
import { TriageRunningError } from "../../domain/errors/triage-running.error.ts";
import type { Feedback } from "../../domain/model/feedback.ts";
import {
  asksForSomething,
  categoriesOf,
  checkEnded,
  givenEvent,
  ratingOf,
  sourceOf,
  text,
} from "../../domain/model/feedback-draft.ts";
import { handlesFeedback } from "../../domain/model/handles-feedback.ts";
import {
  awaitsTriage,
  nextStep,
  triageInput,
} from "../../domain/model/triage-request.ts";
import type {
  GiveFeedbackPort,
  GivenFeedback,
} from "../../ports/in/give-feedback.port.ts";
import type { ViewFeedbackPort } from "../../ports/in/view-feedback.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import { ViewFeedbackQuery } from "../../queries/view-feedback/view-feedback.query.ts";
import type { GiveFeedbackCommand } from "./give-feedback.command.ts";

export class GiveFeedbackUseCase implements GiveFeedbackPort {
  constructor(
    private readonly feedback: Pick<
      FeedbackRepository,
      "of" | "get" | "upsert" | "setTriage"
    >,
    private readonly getTask: GetTaskPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listAgentSpecs: ListAgentSpecsPort,
    private readonly createTask: CreateTaskPort,
    private readonly recordTaskEvent: RecordTaskEventPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly viewFeedback: ViewFeedbackPort,
    private readonly cancelTask: CancelTaskPort,
  ) {}

  async execute({
    caller,
    taskId,
    given,
  }: GiveFeedbackCommand): Promise<GivenFeedback> {
    const task = this.ratedTask(caller, taskId);
    checkEnded(task);
    const rating = ratingOf(given.rating);
    const source = sourceOf(given.source);
    const comment = text(given.comment, "comment");
    const expected = text(given.expected, "expected");
    const categories = categoriesOf(given.categories);
    const earlier = this.feedback.of(task.id, caller);
    const running = this.triageOf(earlier);
    if (running && !Task.isFinal(running.state)) {
      throw new TriageRunningError(earlier?.id, running.id);
    }
    const { noTriage, quote } = given;
    const asks = asksForSomething({ rating, comment, expected, noTriage });
    const stored = this.unitOfWork.run(() => {
      const f = this.feedback.upsert({
        taskId: task.id,
        agent: task.agent,
        givenBy: caller,
        source,
        rating,
        categories,
        ...(comment && { comment }),
        ...(expected && { expected }),
        ...(quote && { quote }),
        status: asks ? "new" : "noted",
      });
      this.recordTaskEvent.execute(
        new RecordTaskEventCommand(
          task.id,
          "feedback.given",
          givenEvent(f, earlier !== null),
        ),
      );
      return f;
    });
    if (!asks) return this.answer(stored, nextStep.noted(noTriage));
    const curator = this.listAgentSpecs
      .execute(new ListAgentSpecsQuery())
      .find(handlesFeedback)?.id;
    if (!curator) return this.answer(stored, nextStep.noCurator);
    try {
      // Outside the transaction: a refused task leaves the feedback `new`.
      const triage = await this.createTask.execute(
        new CreateTaskCommand(caller, curator, triageInput(stored, task)),
      );
      const { row: f, claimed } = this.claimTriage(stored, triage.id);
      if (!claimed) {
        await this.stop(caller, triage.id);
        return this.answer(f, nextStep.superseded);
      }
      return {
        ...this.answer(f, nextStep.triaging(curator, triage.id, task.agent)),
        triageTask: triage,
      };
    } catch (e) {
      if (!(e instanceof DomainError)) throw e;
      return this.answer(stored, nextStep.notStarted(e.message));
    }
  }

  /** Puts the triage on the row, unless another submission won meanwhile. */
  private claimTriage(
    stored: Feedback,
    triageTaskId: string,
  ): { row: Feedback; claimed: boolean } {
    return this.unitOfWork.run(() => {
      const row = this.feedback.get(stored.id) ?? stored;
      if (!awaitsTriage(row)) return { row, claimed: false };
      return {
        row: this.feedback.setTriage(row.id, triageTaskId, "triaging"),
        claimed: true,
      };
    });
  }

  /** Stops a triage nobody will read; one that has ended refuses the cancel. */
  private async stop(caller: Caller, taskId: string): Promise<void> {
    try {
      await this.cancelTask.execute(new CancelTaskCommand(caller, taskId));
    } catch (e) {
      if (!(e instanceof DomainError)) throw e;
    }
  }

  /** The task, if `caller` may rate it: its own tree, or any task for the human. */
  private ratedTask(caller: Caller, id: string): Task {
    if (caller !== "human") {
      return this.getTask.execute(new GetTaskQuery(caller, id, 0)).task;
    }
    const [task] = this.findTaskChain.execute(new FindTaskChainQuery(id));
    if (!task) throw new TaskNotFoundError(id, { ofCaller: false });
    return task;
  }

  private triageOf(f: Feedback | null): Task | undefined {
    return f?.triageTaskId
      ? this.findTaskChain.execute(new FindTaskChainQuery(f.triageTaskId))[0]
      : undefined;
  }

  private answer(f: Feedback, next: string): GivenFeedback {
    const view = this.viewFeedback.execute(new ViewFeedbackQuery(f));
    return { feedback: view, next };
  }
}
