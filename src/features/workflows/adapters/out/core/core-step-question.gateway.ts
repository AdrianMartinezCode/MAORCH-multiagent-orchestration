// Over the core's quiet questions: one to the human is a question of its own,
// one to the caller is `input-required` on the owner's task.
import { AskQuestionsCommand } from "../../../../../core/question/commands/ask-questions/ask-questions.command.ts";
import { WithdrawQuestionCommand } from "../../../../../core/question/commands/withdraw-question/withdraw-question.command.ts";
import type { AskQuestionsPort } from "../../../../../core/question/ports/in/ask-questions.port.ts";
import type { FindQuestionPort } from "../../../../../core/question/ports/in/find-question.port.ts";
import type { WithdrawQuestionPort } from "../../../../../core/question/ports/in/withdraw-question.port.ts";
import { FindQuestionQuery } from "../../../../../core/question/queries/find-question/find-question.query.ts";
import type { EventPublisher } from "../../../../../core/shared/event.publisher.ts";
import type { IdGenerator } from "../../../../../core/shared/id.generator.ts";
import { ApplyTaskChangesCommand } from "../../../../../core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { WithdrawTaskQuestionCommand } from "../../../../../core/task/commands/withdraw-task-question/withdraw-task-question.command.ts";
import type { ApplyTaskChangesPort } from "../../../../../core/task/ports/in/apply-task-changes.port.ts";
import type { FindQuietQuestionPort } from "../../../../../core/task/ports/in/find-quiet-question.port.ts";
import type { WithdrawTaskQuestionPort } from "../../../../../core/task/ports/in/withdraw-task-question.port.ts";
import { FindQuietQuestionQuery } from "../../../../../core/task/queries/find-quiet-question/find-quiet-question.query.ts";
import type { QuestionSeen } from "../../../domain/model/engine-plan.ts";
import type { Announce } from "../../../ports/out/node-task.gateway.ts";
import type {
  StepQuestionAsk,
  StepQuestionGateway,
} from "../../../ports/out/step-question.gateway.ts";

/** Marks the id of a question to the caller: the `seq` of its state event. */
const CALLER = "caller:";

export class CoreStepQuestionGateway implements StepQuestionGateway {
  constructor(
    private readonly askQuestions: AskQuestionsPort,
    private readonly findQuestion: FindQuestionPort,
    private readonly withdrawQuestion: WithdrawQuestionPort,
    private readonly applyTaskChanges: ApplyTaskChangesPort,
    private readonly findQuietQuestion: FindQuietQuestionPort,
    private readonly withdrawTaskQuestion: WithdrawTaskQuestionPort,
    private readonly ids: Pick<IdGenerator, "shortId">,
    private readonly events: Pick<EventPublisher, "publish"> | undefined,
  ) {}

  ask({ to, owner, question }: StepQuestionAsk) {
    return to === "caller"
      ? this.askCaller(owner.task, question.text)
      : this.askHuman(owner, question);
  }

  askedOf(id: string): "human" | "caller" {
    return id.startsWith(CALLER) ? "caller" : "human";
  }

  read(ownerTask: string, id: string): QuestionSeen {
    if (!id.startsWith(CALLER)) {
      const found = this.findQuestion.execute(new FindQuestionQuery(id));
      if (found?.status === "pending") return { status: "open" };
      return found?.answer !== undefined && found.answeredBy !== "cancel"
        ? { status: "answered", answer: found.answer }
        : { status: "dismissed" };
    }
    const asked = this.quiet(ownerTask);
    if (asked?.seq !== seqOf(id)) return { status: "dismissed" };
    if (asked.reply) {
      return { status: "answered", answer: asked.reply.message };
    }
    return asked.open ? { status: "open" } : { status: "dismissed" };
  }

  withdraw(ownerTask: string, id: string): Announce {
    if (id.startsWith(CALLER)) {
      this.withdrawTaskQuestion.execute(
        new WithdrawTaskQuestionCommand(ownerTask, seqOf(id)),
      );
      return () => {};
    }
    const closed = this.withdrawQuestion.execute(
      new WithdrawQuestionCommand(id),
    );
    return () => {
      if (closed) {
        this.events?.publish({ type: "question_answered", question: closed });
      }
    };
  }

  private askHuman(
    owner: StepQuestionAsk["owner"],
    { text, options, multiple }: StepQuestionAsk["question"],
  ) {
    const id = this.ids.shortId();
    const asked = this.askQuestions.execute(
      new AskQuestionsCommand([
        {
          id,
          agent: owner.agent,
          thread: owner.thread,
          quiet: true,
          question: text,
          options,
          multiple,
        },
      ]),
    );
    return {
      id,
      announce: () => {
        for (const question of asked) {
          this.events?.publish({ type: "question_asked", question });
        }
      },
    };
  }

  private askCaller(taskId: string, message: string) {
    const { queued } = this.applyTaskChanges.execute(
      new ApplyTaskChangesCommand([
        {
          op: "update",
          taskId,
          state: "input-required",
          message,
          quiet: true,
        },
      ]),
    );
    const asked = this.quiet(taskId);
    if (!asked) throw new Error(`the task ${taskId} kept no question`);
    return {
      id: `${CALLER}${asked.seq}`,
      announce: () => {
        for (const message of queued) {
          this.events?.publish({ type: "message_queued", message });
        }
      },
    };
  }

  private quiet(taskId: string) {
    return this.findQuietQuestion.execute(new FindQuietQuestionQuery(taskId));
  }
}

const seqOf = (id: string): number => Number(id.slice(CALLER.length));
