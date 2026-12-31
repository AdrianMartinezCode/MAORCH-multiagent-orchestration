import type { QuestionAnswer } from "../../domain/model/question.ts";

/**
 * The outside session that relayed an answer: `confirmed` by the human on the
 * page (ADR 0144), or `trusted` by their setting (ADR 0146).
 */
export type AnswerRelay = { by: string; how: "confirmed" | "trusted" };

export class AnswerQuestionCommand {
  constructor(
    readonly id: string,
    /** A string is the CLI's one text: an exact option is chosen, else free text. */
    readonly answer: QuestionAnswer | string,
    readonly relay?: AnswerRelay,
  ) {}
}
