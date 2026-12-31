// The one tool an outside session has for a question: it relays its human's
// answer, which does nothing until the human confirms it on the page (ADR 0144),
// or applies at once when the human trusts the session (ADR 0146). No file
// under adapters/in/mcp/ may import `answer-question` or `confirm-answer`
// (test/layers); agents are never offered the tool.
import { z } from "zod";
import { RelayAnswerCommand } from "../../../../core/question/commands/relay-answer/relay-answer.command.ts";
import type { RelayAnswerPort } from "../../../../core/question/ports/in/relay-answer.port.ts";
import type { Caller } from "../../../../core/shared/caller.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { parseArgs, toolSchema } from "../tool-schema.ts";

const error =
  "expected question_id (string), choices? (string[]), text? (string)";

const schema = z.object({
  question_id: z.string({ error }).describe("From the notice"),
  choices: z
    .array(z.string({ error }), { error })
    .describe("Options the human chose")
    .optional(),
  text: z.string({ error }).describe("The human's own words").optional(),
});

export const answerQuestionTool = {
  name: "answer_question",
  description:
    "Relays your human's own answer to a question an agent asked them (shown in a task's notices). It does nothing until the human confirms it on the page, unless the human trusts this session's relays: then it is applied at once. Never answer for them.",
  inputSchema: toolSchema(schema),
  // All this tool may reach: `relayAnswer`.
  async call(
    deps: { tasks: { relayAnswer: RelayAnswerPort } },
    caller: Caller,
    args: Record<string, unknown>,
  ) {
    const { question_id, choices, text } = parseArgs(schema, args);
    const { question, taskId, applied } = deps.tasks.relayAnswer.execute(
      new RelayAnswerCommand(caller, question_id, {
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
} satisfies ExternalTool;
