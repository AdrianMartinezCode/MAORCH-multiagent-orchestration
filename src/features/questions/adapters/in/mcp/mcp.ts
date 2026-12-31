// The one tool an outside session has for a question: it relays its human's
// answer, which does nothing until the human confirms it on the page (ADR 0144),
// or applies at once when the human trusts the session (ADR 0146). This file
// never imports `answerQuestion`; agents are never offered the tool.

import { RelayAnswerCommand } from "../../../../../core/question/commands/relay-answer/relay-answer.command.ts";
import type { RelayAnswerPort } from "../../../../../core/question/ports/in/relay-answer.port.ts";
import { RefusedError } from "../../../../../core/shared/refused.error.ts";
import type { ExternalPart, ExternalTool } from "../../../../types.ts";

/** All this tool may reach: `answer-question` stays out of an outside session's reach. */
type RelayDeps = { tasks: { relayAnswer: RelayAnswerPort } };

const strings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((s) => typeof s === "string");

const ANSWER_QUESTION: ExternalTool = {
  name: "answer_question",
  description:
    "Relays your human's own answer to a question an agent asked them (shown in a task's notices). It does nothing until the human confirms it on the page, unless the human trusts this session's relays: then it is applied at once. Never answer for them.",
  inputSchema: {
    type: "object",
    properties: {
      question_id: { type: "string", description: "From the notice" },
      choices: {
        type: "array",
        items: { type: "string" },
        description: "Options the human chose",
      },
      text: { type: "string", description: "The human's own words" },
    },
    required: ["question_id"],
  },
  call: async (deps: RelayDeps, caller, args) => {
    const { question_id: id, choices, text } = args;
    if (
      typeof id !== "string" ||
      (choices !== undefined && !strings(choices)) ||
      (text !== undefined && typeof text !== "string")
    ) {
      throw new RefusedError(
        "expected question_id (string), choices? (string[]), text? (string)",
        "invalid",
      );
    }
    const { question, taskId, applied } = deps.tasks.relayAnswer.execute(
      new RelayAnswerCommand(caller, id, {
        ...(choices !== undefined && { choices }),
        ...(text !== undefined && { text }),
      }),
    );
    if (applied) {
      return { id: question.id, status: "answered", answer: question.answer };
    }
    return {
      id: question.id,
      status: "proposed",
      answer: question.proposal?.answer,
      confirm_on: `/tasks/${taskId}`,
    };
  },
};

export const QUESTIONS_EXTERNAL: ExternalPart = { tools: [ANSWER_QUESTION] };
