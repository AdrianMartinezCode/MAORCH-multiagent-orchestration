// `pnpm cli questions` and `pnpm cli answer <id> "<text>"` (ADR 0055).
import type { CliCommand } from "../../../../features/adapter-types.ts";
import { answerQuestionCli } from "./answer-question.cli.ts";
import { listPendingQuestionsCli } from "./list-pending-questions.cli.ts";

/** In the order the usage text lists them. */
export const QUESTIONS_CLI: CliCommand[] = [
  listPendingQuestionsCli,
  answerQuestionCli,
];
