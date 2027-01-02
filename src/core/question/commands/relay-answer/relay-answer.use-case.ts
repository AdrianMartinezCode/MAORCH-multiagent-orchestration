import type { Question } from "../../domain/model/question.ts";
import type { CheckAnswerTrustPort } from "../../ports/in/check-answer-trust.port.ts";
import type { ConfirmAnswerPort } from "../../ports/in/confirm-answer.port.ts";
import type { ProposeAnswerPort } from "../../ports/in/propose-answer.port.ts";
import type { RelayAnswerPort } from "../../ports/in/relay-answer.port.ts";
import { CheckAnswerTrustQuery } from "../../queries/check-answer-trust/check-answer-trust.query.ts";
import { ConfirmAnswerCommand } from "../confirm-answer/confirm-answer.command.ts";
import { ProposeAnswerCommand } from "../propose-answer/propose-answer.command.ts";
import type { RelayAnswerCommand } from "./relay-answer.command.ts";

/** It answers only through `confirmAnswer`, so a relay skips none of its checks. */
export class RelayAnswerUseCase implements RelayAnswerPort {
  constructor(
    private readonly proposeAnswer: ProposeAnswerPort,
    private readonly checkAnswerTrust: CheckAnswerTrustPort,
    private readonly confirmAnswer: ConfirmAnswerPort,
  ) {}

  execute({ caller, id, answer }: RelayAnswerCommand): {
    question: Question;
    taskId: string;
    applied: boolean;
  } {
    const proposed = this.proposeAnswer.execute(
      new ProposeAnswerCommand(caller, id, answer),
    );
    const at = proposed.question.proposal?.at;
    if (
      !at ||
      !this.checkAnswerTrust.execute(new CheckAnswerTrustQuery(caller))
    ) {
      return { ...proposed, applied: false };
    }
    const { question } = this.confirmAnswer.execute(
      new ConfirmAnswerCommand(id, at, "trusted"),
    );
    return { question, taskId: proposed.taskId, applied: true };
  }
}
