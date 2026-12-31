// Asking the human a question and answering it (ADR 0055) as a feature
// module (ADR 0133). The questions store, their use cases, the `ask_human`
// tool and the held-questions list saved with the turn are in core.
import { QUESTIONS_TOOLS } from "../../core/engine/question-tools/question-tools.ts";
import { defineFeature } from "../adapter-types.ts";
import { QUESTIONS_CLI } from "./adapters/in/cli/cli.ts";
import { questionRoutes } from "./adapters/in/http/route.ts";
import { QUESTIONS_EXTERNAL } from "./adapters/in/mcp/mcp.ts";
import { QUESTIONS_MIGRATION } from "./adapters/out/sqlite/migration.ts";

export const questions = defineFeature({
  id: "questions",
  tools: QUESTIONS_TOOLS,
  external: QUESTIONS_EXTERNAL,
  migrations: [QUESTIONS_MIGRATION],
  routes: questionRoutes,
  cli: QUESTIONS_CLI,
});
