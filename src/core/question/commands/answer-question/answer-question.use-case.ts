// Answering an agent's question (ADR 0055). The answer reaches the agent as a
// message from the human in the same thread, like an approval's wake-up.

import type { Clock } from "../../../../ports/clock.ts";
import type { EventPublisher } from "../../../../ports/events.ts";
import type { MessageQueue } from "../../../../ports/store/queue.ts";
import type { Envelope } from "../../../domain/types.ts";
import { AnnounceEndedThreadsCommand } from "../../../message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { DismissStaleWaitsCommand } from "../../../message/commands/dismiss-stale-waits/dismiss-stale-waits.command.ts";
import type { AnnounceEndedThreadsPort } from "../../../message/ports/in/announce-ended-threads.port.ts";
import type { DismissStaleWaitsPort } from "../../../message/ports/in/dismiss-stale-waits.port.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { QuestionClosedError } from "../../domain/errors/question-closed.error.ts";
import { QuestionNotFoundError } from "../../domain/errors/question-not-found.error.ts";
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
    private readonly messages: Pick<MessageQueue, "get" | "enqueue">,
    private readonly dismissStaleWaits: DismissStaleWaitsPort,
    private readonly announceEndedThreads: AnnounceEndedThreadsPort,
    private readonly clock: Pick<Clock, "now">,
    private readonly events: EventPublisher,
  ) {}

  execute({ id, answer, relay }: AnswerQuestionCommand): {
    question: Question;
    message: Envelope;
  } {
    // `save` checks nothing: the question is read, checked and saved in here.
    const out = this.unitOfWork.run(() => {
      const current = this.questions.get(id);
      if (!current) throw new QuestionNotFoundError(id);
      if (current.status !== "pending") throw alreadyAnswered(id);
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
      if (!question) throw alreadyAnswered(id);
      this.questions.save(question);
      return { question, message: this.wake(question, line, relay) };
    });
    if ("stale" in out) {
      this.announceEndedThreads.execute(
        new AnnounceEndedThreadsCommand([out.stale]),
      );
      throw new QuestionClosedError(
        `question ${id} belongs to an ended task (${out.stale.why}); dismissed`,
      );
    }
    const { question, message } = out;
    this.events.emit({ type: "question_answered", question });
    this.events.emit({ type: "message_queued", message });
    return { question, message };
  }

  /** The message that takes the answer to the agent. */
  private wake(
    question: Question,
    line: string,
    relay: AnswerRelay | undefined,
  ): Envelope {
    const trigger = this.messages.get(question.messageId);
    return this.messages.enqueue({
      thread: question.thread,
      from: "human",
      to: question.agent,
      kind: "reply",
      replyTo: question.messageId,
      cause: question.messageId,
      body: `Answer to your question ${question.id} ("${firstLine(question.question)}"): ${line}${relay ? ` (relayed by ${relay.by}, ${relay.how === "trusted" ? "trusted by the human setting" : "confirmed by the human"})` : ""}`,
      hops: trigger?.hops ?? 0,
    });
  }
}

const alreadyAnswered = (id: string) =>
  new QuestionClosedError(`question ${id} is already answered`);

const firstLine = (s: string) => {
  const line = s.trim().split("\n", 1)[0] ?? "";
  return line.length > 120 ? `${line.slice(0, 117)}...` : line;
};
