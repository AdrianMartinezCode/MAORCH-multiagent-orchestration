// The questions of `human` steps. Both kinds are quiet (ADR 0222): the answer
// is stored, wakes nobody, and the engine reads it here.
import type { QuestionSeen } from "../../domain/model/engine-plan.ts";
import type { HumanQuestion } from "../../domain/model/human-question.ts";
import type { Announce } from "./node-task.gateway.ts";

export type StepQuestionAsk = {
  /** `caller` is asked through the owner's task, which then waits for input. */
  readonly to: "human" | "caller";
  readonly owner: {
    readonly task: string;
    readonly agent: string;
    readonly thread: string;
  };
  readonly question: HumanQuestion;
};

/** `ask` and `withdraw` run inside the caller's transaction. */
export interface StepQuestionGateway {
  ask(ask: StepQuestionAsk): {
    readonly id: string;
    readonly announce: Announce;
  };
  read(ownerTask: string, id: string): QuestionSeen;
  /** Whom the question with this id was put to. */
  askedOf(id: string): "human" | "caller";
  /** Nothing happens to a question that is no longer open. */
  withdraw(ownerTask: string, id: string): Announce;
}
