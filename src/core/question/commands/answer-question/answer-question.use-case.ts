// Answering an agent's question (ADR 0055). The answer reaches the agent as a
// message from the human in the same thread, like an approval's wake-up.

import { AnnounceEndedThreadsCommand } from "../../../message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { DismissStaleWaitsCommand } from "../../../message/commands/dismiss-stale-waits/dismiss-stale-waits.command.ts";
import { SendMessageCommand } from "../../../message/commands/send-message/send-message.command.ts";
import type { Message } from "../../../message/domain/model/message.ts";
import type { AnnounceEndedThreadsPort } from "../../../message/ports/in/announce-ended-threads.port.ts";
import type { DismissStaleWaitsPort } from "../../../message/ports/in/dismiss-stale-waits.port.ts";
import type { FindMessagePort } from "../../../message/ports/in/find-message.port.ts";
import type { SendMessagePort } from "../../../message/ports/in/send-message.port.ts";
import { FindMessageQuery } from "../../../message/queries/find-message/find-message.query.ts";
import type { Clock } from "../../../shared/clock.ts";
import type { EventPublisher } from "../../../shared/event.publisher.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { QuestionAnsweredError } from "../../domain/errors/question-answered.error.ts";
import { QuestionNotFoundError } from "../../domain/errors/question-not-found.error.ts";
import { QuestionTaskEndedError } from "../../domain/errors/question-task-ended.error.ts";
import { Question } from "../../domain/model/question.ts";
import type { AnswerQuestionPort } from "../../ports/in/answer-question.port.ts";
import type { QuestionRepository } from "../../ports/out/question.repository.ts";
import type {
  AnswerQuestionCommand,
  AnswerRelay,
} from "./answer-question.command.ts";

export class AnswerQuestionUseCase implements AnswerQuestionPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly questions: Pick<QuestionRepository, "get" | "save">,
    private readonly findMessage: FindMessagePort,
    private readonly sendMessage: SendMessagePort,
    private readonly dismissStaleWaits: DismissStaleWaitsPort,
    private readonly announceEndedThreads: AnnounceEndedThreadsPort,
    private readonly clock: Pick<Clock, "now">,
    private readonly events: Pick<EventPublisher, "publish">,
  ) {}

  execute({ id, answer, relay }: AnswerQuestionCommand): {
    question: Question;
    message?: Message;
  } {
    // `save` checks nothing: the question is read, checked and saved in here.
    const out = this.unitOfWork.run(() => {
      const current = this.questions.get(id);
      if (!current) throw new QuestionNotFoundError(id);
      Question.checkPending(current);
      const line = Question.answerText(
        current,
        typeof answer === "string"
          ? Question.fromText(current, answer)
          : answer,
      );
      const stale = this.dismissStaleWaits.execute(
        new DismissStaleWaitsCommand(current.thread),
      );
      // Returned, not thrown, so the dismissal commits (ADR 0093).
      if (stale) return { stale };
      const question = Question.answer(
        current,
        line,
        relay?.how === "trusted" ? "relayed" : "human",
        new Date(this.clock.now()).toISOString(),
      );
      if (!question) throw new QuestionAnsweredError(id);
      this.questions.save(question);
      // A quiet question has no message, and its answer wakes nobody.
      const { messageId } = question;
      if (messageId === undefined) return { question };
      return {
        question,
        message: this.wake(question, messageId, line, relay),
      };
    });
    if ("stale" in out) {
      this.announceEndedThreads.execute(
        new AnnounceEndedThreadsCommand([out.stale]),
      );
      throw new QuestionTaskEndedError(id, out.stale.why);
    }
    const { question, message } = out;
    this.events.publish({ type: "question_answered", question });
    if (!message) return { question };
    this.events.publish({ type: "message_queued", message });
    return { question, message };
  }

  /** The message that takes the answer to the agent. */
  private wake(
    question: Question,
    messageId: string,
    line: string,
    relay: AnswerRelay | undefined,
  ): Message {
    const trigger = this.findMessage.execute(new FindMessageQuery(messageId));
    return this.sendMessage.execute(
      new SendMessageCommand({
        thread: question.thread,
        from: "human",
        to: question.agent,
        kind: "reply",
        replyTo: messageId,
        cause: messageId,
        body: `Answer to your question ${question.id} ("${firstLine(question.question)}"): ${line}${relay ? ` (relayed by ${relay.by}, ${relay.how === "trusted" ? "trusted by the human setting" : "confirmed by the human"})` : ""}`,
        hops: trigger?.hops ?? 0,
      }),
    );
  }
}

const firstLine = (s: string) => {
  const line = s.trim().split("\n", 1)[0] ?? "";
  return line.length > 120 ? `${line.slice(0, 117)}...` : line;
};
