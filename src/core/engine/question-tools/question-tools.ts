import type { FeatureTool } from "../../../features/types.ts";
import { executeQuestion } from "./execute-question.ts";
import { questionTerm, toQuestionAction } from "./question-action.ts";
import { ASK_HUMAN_SPEC } from "./question-tool-specs.ts";

/** `ask_human` (ADR 0055): every agent has it. */
export const ASK_HUMAN: FeatureTool = {
  name: ASK_HUMAN_SPEC.name,
  kind: ASK_HUMAN_SPEC.name,
  description: ASK_HUMAN_SPEC.description,
  inputSchema: ASK_HUMAN_SPEC.parameters,
  toAction: toQuestionAction,
  term: questionTerm,
  execute: executeQuestion,
};

export const QUESTIONS_TOOLS: FeatureTool[] = [ASK_HUMAN];
