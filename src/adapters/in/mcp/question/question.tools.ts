import type { ExternalPart } from "../../../../features/types.ts";
import { answerQuestionTool } from "./answer-question.tool.ts";

export const QUESTIONS_EXTERNAL: ExternalPart = {
  tools: [answerQuestionTool],
};
