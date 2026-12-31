import type { FeatureAction } from "../../../features/types.ts";
import type { ToolCall } from "../../turn/domain/model/tool-call.ts";
import { MAX_OPTIONS, Question } from "../../question/domain/model/question.ts";

/** A question to the human with optional choices (ADR 0055). */
export type AskHuman = {
  kind: "ask_human";
  question: string;
  options: string[];
  multiple: boolean;
};

const asFeature = (action: AskHuman) => action as unknown as FeatureAction;
/** The `ask_human` feature action as the action it is. */
export const asAsk = (action: FeatureAction) => action as unknown as AskHuman;

const nonEmpty = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";

/** Parses an `ask_human` call, or explains why it cannot. */
export function toQuestionAction(
  call: ToolCall,
): { action: FeatureAction } | { error: string } {
  const { question, options, multiple } = call.args;
  if (typeof question !== "string" || !Question.hasText(question)) {
    return {
      error: "ask_human needs a non-empty string argument 'question'",
    };
  }
  const opts = options ?? [];
  if (
    !Array.isArray(opts) ||
    !opts.every(nonEmpty) ||
    !Question.validOptions(opts)
  ) {
    return {
      error: `ask_human 'options' must be up to ${MAX_OPTIONS} different non-empty strings`,
    };
  }
  if (multiple !== undefined && typeof multiple !== "boolean") {
    return { error: "ask_human 'multiple' must be a boolean" };
  }
  return {
    action: asFeature({
      kind: "ask_human",
      question,
      options: opts.map((o) => o.trim()),
      multiple: multiple === true && opts.length > 1,
    }),
  };
}

export const questionTerm = () => ["ask_human"];
