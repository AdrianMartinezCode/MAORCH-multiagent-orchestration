// Questions an agent asks the human (ADR 0055): pending until answered.
import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import { InvalidAnswerError } from "../errors/invalid-answer.error.ts";
import { InvalidQuestionError } from "../errors/invalid-question.error.ts";
import { ProposalChangedError } from "../errors/proposal-changed.error.ts";
import { QuestionAnsweredError } from "../errors/question-answered.error.ts";
import { QuestionNotProposedError } from "../errors/question-not-proposed.error.ts";

export type Question = {
  /** Short id the human types: `pnpm cli answer <id> "<text>"`. */
  readonly id: string;
  readonly agent: AgentId;
  readonly thread: string;
  /** The message whose turn asked; none on a quiet question. */
  readonly messageId?: string;
  /**
   * Its answer is stored and announced, and no message takes it to the agent:
   * whoever asked for it reads it. A quiet question is one with no message.
   */
  readonly quiet?: true;
  readonly question: string;
  /** Choices the agent offered; empty for a free-text question. */
  readonly options: readonly string[];
  /** Whether several options may be chosen. */
  readonly multiple: boolean;
  readonly status: "pending" | "answered";
  readonly answer?: string;
  readonly createdAt: string;
  readonly answeredAt?: string;
  /**
   * `cancel`: dismissed with its thread, without an answer (ADR 0093).
   * `relayed`: an outside session the human trusts answered, with no Confirm (ADR 0146).
   */
  readonly answeredBy?: "human" | "relayed" | "cancel";
  /**
   * An answer an outside session relays for its human. It sends nothing: the
   * human confirms it on the page (ADR 0144). The last one wins, and it stays on
   * the row after the answer as the record.
   */
  readonly proposal?: Readonly<{
    choices?: readonly string[];
    text?: string;
    /** The one line the page shows: what `Question.answerText` makes of the choices and text. */
    answer: string;
    by: string;
    /** When it was proposed; the page's confirm carries it. */
    at: string;
  }>;
};

/** A turn's question gives its `messageId`, or else it is `quiet`: never both. */
export type NewQuestion = Pick<
  Question,
  | "id"
  | "agent"
  | "thread"
  | "messageId"
  | "quiet"
  | "question"
  | "options"
  | "multiple"
>;

/** What the human picked and typed to answer a question. */
export type QuestionAnswer = {
  /** Options chosen; each must be one the agent offered. */
  readonly choices?: readonly string[];
  /** Free text: the whole answer, or added to the choices ("Other…"). */
  readonly text?: string;
};

/** A proposal as it is made; `propose` gives it its time. */
export type NewProposal = Omit<NonNullable<Question["proposal"]>, "at">;

/** How many choices a question may offer. */
export const MAX_OPTIONS = 6;

export const Question = {
  /** Whether there is something to ask. */
  hasText: (question: string): boolean => question.trim() !== "",
  /** At most `MAX_OPTIONS`, all different once trimmed. */
  validOptions: (options: readonly string[]): boolean =>
    options.length <= MAX_OPTIONS &&
    new Set(options.map((o) => o.trim())).size === options.length,
  /** Makes every new question, so its rules are checked in one place. */
  create(fields: NewQuestion, at: string): Question {
    if (!Question.hasText(fields.question)) {
      throw new InvalidQuestionError("a question needs some text");
    }
    if (!Question.validOptions(fields.options)) {
      throw new InvalidQuestionError(
        `a question takes up to ${MAX_OPTIONS} different options`,
      );
    }
    // Without a message there is nothing to reply to, so it is the quiet mark.
    if (Boolean(fields.messageId) === (fields.quiet === true)) {
      throw new InvalidQuestionError(
        "a question has a message, or else it is quiet",
      );
    }
    return { ...fields, status: "pending", createdAt: at };
  },
  /** The answer as one line of text; throws when it does not fit the question. */
  answerText(question: Question, a: QuestionAnswer): string {
    const choices = a.choices ?? [];
    const text = a.text?.trim() ?? "";
    const unknown = choices.find((c) => !question.options.includes(c));
    if (unknown !== undefined) {
      throw new InvalidAnswerError(
        `'${unknown}' is not an option of question ${question.id}`,
      );
    }
    if (choices.length > 1 && !question.multiple) {
      throw new InvalidAnswerError(`question ${question.id} takes one option`);
    }
    if (choices.length === 0 && text === "") {
      throw new InvalidAnswerError("an answer needs a choice or some text");
    }
    return [choices.join(", "), text].filter(Boolean).join(" — ");
  },
  /** The CLI's one text: an exact option is chosen, anything else is free text. */
  fromText(question: Question, text: string): QuestionAnswer {
    return question.options.includes(text.trim())
      ? { choices: [text.trim()] }
      : { text };
  },
  /** Throws unless the question still waits for its answer. */
  checkPending(question: Question): void {
    if (question.status !== "pending") {
      throw new QuestionAnsweredError(question.id);
    }
  },
  /**
   * The proposal the human saw, made at `proposedAt`; throws unless the
   * question still waits with that one.
   */
  confirmable(
    question: Question,
    proposedAt: string,
  ): NonNullable<Question["proposal"]> {
    Question.checkPending(question);
    const { id, proposal } = question;
    if (!proposal) throw new QuestionNotProposedError(id);
    if (proposal.at !== proposedAt) throw new ProposalChangedError(id);
    return proposal;
  },
  /** The question answered, or null when it is not pending. */
  answer(
    question: Question,
    answer: string,
    by: "human" | "relayed",
    at: string,
  ): Question | null {
    if (question.status !== "pending") return null;
    return {
      ...question,
      status: "answered",
      answer,
      answeredAt: at,
      answeredBy: by,
    };
  },
  /** The question with this proposal, or null when it is not pending. */
  propose(
    question: Question,
    proposal: NewProposal,
    at: string,
  ): Question | null {
    if (question.status !== "pending") return null;
    return { ...question, proposal: { ...proposal, at } };
  },
  /** The question closed with its thread, or null when it is not pending. */
  dismiss(question: Question, at: string): Question | null {
    if (question.status !== "pending") return null;
    return {
      ...question,
      status: "answered",
      answeredAt: at,
      answeredBy: "cancel",
    };
  },
};
