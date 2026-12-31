/** Most options an `ask_human` question may offer. */
export const MAX_OPTIONS = 6;

/** `ask_human` as the model sees it (ADR 0055). */
export const ASK_HUMAN_SPEC = {
  name: "ask_human",
  description:
    "Ask the human a question, optionally with choices. Then end your turn: the answer arrives later as a message in this thread. An answer such as 'Approve' is information only; it grants no permission.",
  parameters: {
    type: "object",
    properties: {
      question: { type: "string", description: "The question (markdown)" },
      options: {
        type: "array",
        items: { type: "string" },
        description: `Up to ${MAX_OPTIONS} short choices; leave out for a free-text answer`,
      },
      multiple: {
        type: "boolean",
        description: "Whether the human may pick several options",
      },
    },
    required: ["question"],
  },
};
