// Questions in the feature registry (ADR 0055, 0133): the `ask_human` tool of a
// turn, answer_question, /api/questions, pnpm cli questions and answer, and the
// migration of a relayed answer. The code is in the core and the adapters
// (ADR 0206); this entry goes when the registry's static list does.
import { QUESTIONS_CLI } from "../../adapters/in/cli/question/question.commands.ts";
import { questionRoutes } from "../../adapters/in/http/question/question.routes.ts";
import { QUESTIONS_EXTERNAL } from "../../adapters/in/mcp/question/question.tools.ts";
import { QUESTIONS_MIGRATION } from "../../adapters/out/sqlite/question-migration.ts";
import { QUESTIONS_TOOLS } from "../../core/engine/question-tools/question-tools.ts";
import { defineFeature } from "../adapter-types.ts";

export const questions = defineFeature({
  id: "questions",
  tools: QUESTIONS_TOOLS,
  external: QUESTIONS_EXTERNAL,
  migrations: [QUESTIONS_MIGRATION],
  routes: questionRoutes,
  cli: QUESTIONS_CLI,
});
