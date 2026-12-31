import type { Caller } from "../../../domain/caller.ts";
import type { QuestionAnswer } from "../../domain/model/question.ts";

export class RelayAnswerCommand {
  constructor(
    readonly caller: Caller,
    readonly id: string,
    readonly answer: QuestionAnswer,
  ) {}
}
