import type { UseCase } from "../../../shared/use-case.ts";
import type { RelayAnswerCommand } from "../../commands/relay-answer/relay-answer.command.ts";
import type { Question } from "../../domain/model/question.ts";

/**
 * Proposes the answer, and when the human trusts the caller, confirms it at once
 * with every check of the page's confirm (ADR 0146). Otherwise it waits for the
 * page's Confirm.
 */
export interface RelayAnswerPort
  extends UseCase<
    RelayAnswerCommand,
    { question: Question; taskId: string; applied: boolean }
  > {}
