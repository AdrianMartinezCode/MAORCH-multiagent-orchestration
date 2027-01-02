// The question's use cases (ADR 0206), built by hand over one store and event
// bus. Those of a thread's end come from the message module.

import type { Transactional } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { AnswerQuestionUseCase } from "../core/question/commands/answer-question/answer-question.use-case.ts";
import { AskQuestionsUseCase } from "../core/question/commands/ask-questions/ask-questions.use-case.ts";
import { ConfirmAnswerUseCase } from "../core/question/commands/confirm-answer/confirm-answer.use-case.ts";
import { ProposeAnswerUseCase } from "../core/question/commands/propose-answer/propose-answer.use-case.ts";
import { RelayAnswerUseCase } from "../core/question/commands/relay-answer/relay-answer.use-case.ts";
import { WithdrawQuestionUseCase } from "../core/question/commands/withdraw-question/withdraw-question.use-case.ts";
import type { AnswerQuestionPort } from "../core/question/ports/in/answer-question.port.ts";
import type { AskQuestionsPort } from "../core/question/ports/in/ask-questions.port.ts";
import type { CheckAnswerTrustPort } from "../core/question/ports/in/check-answer-trust.port.ts";
import type { ConfirmAnswerPort } from "../core/question/ports/in/confirm-answer.port.ts";
import type { FindQuestionPort } from "../core/question/ports/in/find-question.port.ts";
import type { ListPendingQuestionsPort } from "../core/question/ports/in/list-pending-questions.port.ts";
import type { RelayAnswerPort } from "../core/question/ports/in/relay-answer.port.ts";
import type { WithdrawQuestionPort } from "../core/question/ports/in/withdraw-question.port.ts";
import type { QuestionRepository } from "../core/question/ports/out/question.repository.ts";
import { CheckAnswerTrustUseCase } from "../core/question/queries/check-answer-trust/check-answer-trust.use-case.ts";
import { FindQuestionUseCase } from "../core/question/queries/find-question/find-question.use-case.ts";
import { ListPendingQuestionsUseCase } from "../core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { ExternalCallerModule } from "./external-caller.module.ts";
import type { MessageModule } from "./message.module.ts";
import type { Reads } from "./reads.module.ts";

export type QuestionModule = {
  askQuestions: AskQuestionsPort;
  /** For the human's entry points only: an outside session gets `relayAnswer`. */
  answerQuestion: AnswerQuestionPort;
  confirmAnswer: ConfirmAnswerPort;
  relayAnswer: RelayAnswerPort;
  checkAnswerTrust: CheckAnswerTrustPort;
  listPendingQuestions: ListPendingQuestionsPort;
  findQuestion: FindQuestionPort;
  withdrawQuestion: WithdrawQuestionPort;
};

/** What is pending, for `readsModule`. */
export function questionReadsModule(questions: QuestionRepository): {
  listPendingQuestions: ListPendingQuestionsPort;
} {
  return {
    listPendingQuestions: new ListPendingQuestionsUseCase(questions),
  };
}

export function questionModule({
  store,
  reads,
  events,
  clock,
  message,
  externalCallers,
}: {
  store: Transactional & { questions: QuestionRepository };
  /** From `readsModule`, over the same store. */
  reads: Pick<Reads, "listPendingQuestions">;
  events: EventPublisher;
  clock: Clock;
  /** From `externalCallerModule`, over the same store. */
  externalCallers: Pick<ExternalCallerModule, "find">;
  /** From `messageModule`, over the same store and bus. */
  message: MessageModule;
}): QuestionModule {
  const { questions } = store;
  const unitOfWork = new SqliteUnitOfWork(store);
  const answerQuestion = new AnswerQuestionUseCase(
    unitOfWork,
    questions,
    message.findMessage,
    message.sendMessage,
    message.dismissStaleWaits,
    message.announceEndedThreads,
    clock,
    events,
  );
  const confirmAnswer = new ConfirmAnswerUseCase(questions, answerQuestion);
  const checkAnswerTrust = new CheckAnswerTrustUseCase(externalCallers.find);
  return {
    askQuestions: new AskQuestionsUseCase(questions, clock),
    answerQuestion,
    confirmAnswer,
    relayAnswer: new RelayAnswerUseCase(
      new ProposeAnswerUseCase(
        unitOfWork,
        questions,
        message.checkThreadVisible,
        clock,
        events,
      ),
      checkAnswerTrust,
      confirmAnswer,
    ),
    checkAnswerTrust,
    listPendingQuestions: reads.listPendingQuestions,
    findQuestion: new FindQuestionUseCase(questions),
    withdrawQuestion: new WithdrawQuestionUseCase(questions, clock),
  };
}
