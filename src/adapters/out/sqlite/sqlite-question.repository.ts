// Questions an agent asks the human (ADR 0055): pending until answered.
import type Database from "better-sqlite3";
import type {
  NewQuestion,
  Question,
} from "../../../core/question/domain/model/question.ts";
import type { QuestionRepository } from "../../../core/question/ports/out/question.repository.ts";
import { now } from "./rows.ts";

type Row = {
  id: string;
  agent: string;
  thread: string;
  message_id: string;
  question: string;
  options_json: string;
  multiple: number;
  status: Question["status"];
  answer: string | null;
  created_at: string;
  answered_at: string | null;
  answered_by: "human" | "relayed" | "cancel" | null;
  proposed_json: string | null;
  proposed_by: string | null;
  proposed_at: string | null;
};

const toQuestion = (r: Row): Question => ({
  id: r.id,
  agent: r.agent,
  thread: r.thread,
  messageId: r.message_id,
  question: r.question,
  options: JSON.parse(r.options_json),
  multiple: r.multiple === 1,
  status: r.status,
  ...(r.answer !== null && { answer: r.answer }),
  createdAt: r.created_at,
  ...(r.answered_at !== null && { answeredAt: r.answered_at }),
  ...(r.status === "answered" && { answeredBy: r.answered_by ?? "human" }),
  ...(r.proposed_json !== null &&
    r.proposed_by !== null &&
    r.proposed_at !== null && {
      proposal: {
        ...JSON.parse(r.proposed_json),
        by: r.proposed_by,
        at: r.proposed_at,
      },
    }),
});

const proposalColumns = (proposal: Question["proposal"]) => {
  if (!proposal) {
    return { proposed_json: null, proposed_by: null, proposed_at: null };
  }
  const { by, at, ...rest } = proposal;
  return {
    proposed_json: JSON.stringify(rest),
    proposed_by: by,
    proposed_at: at,
  };
};

const toRow = (q: Question): Row => ({
  id: q.id,
  agent: q.agent,
  thread: q.thread,
  message_id: q.messageId,
  question: q.question,
  options_json: JSON.stringify(q.options),
  multiple: q.multiple ? 1 : 0,
  status: q.status,
  answer: q.answer ?? null,
  created_at: q.createdAt,
  answered_at: q.answeredAt ?? null,
  answered_by: q.answeredBy ?? null,
  ...proposalColumns(q.proposal),
});

export class SqliteQuestionRepository implements QuestionRepository {
  constructor(private readonly db: Database.Database) {}

  insert(question: Question): void {
    this.db
      .prepare(
        `INSERT INTO questions (id, agent, thread, message_id, question, options_json, multiple,
           status, answer, created_at, answered_at, answered_by,
           proposed_json, proposed_by, proposed_at)
         VALUES (@id, @agent, @thread, @message_id, @question, @options_json, @multiple,
           @status, @answer, @created_at, @answered_at, @answered_by,
           @proposed_json, @proposed_by, @proposed_at)`,
      )
      .run(toRow(question));
  }

  save(question: Question): void {
    this.db
      .prepare(
        `UPDATE questions SET agent = @agent, thread = @thread, message_id = @message_id,
           question = @question, options_json = @options_json, multiple = @multiple,
           status = @status, answer = @answer, created_at = @created_at,
           answered_at = @answered_at, answered_by = @answered_by,
           proposed_json = @proposed_json, proposed_by = @proposed_by,
           proposed_at = @proposed_at
         WHERE id = @id`,
      )
      .run(toRow(question));
  }

  pendingOfThread(thread: string): Question[] {
    return (
      this.db
        .prepare(
          "SELECT * FROM questions WHERE thread = ? AND status = 'pending' ORDER BY created_at, rowid",
        )
        .all(thread) as Row[]
    ).map(toQuestion);
  }

  // `add`, `answer`, `propose` and `dismissThread` hold rules that are now the
  // entity's. They go when the callers are switched.
  add(q: NewQuestion): Question {
    this.db
      .prepare(
        `INSERT INTO questions (id, agent, thread, message_id, question, options_json, multiple,
                                status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .run(
        q.id,
        q.agent,
        q.thread,
        q.messageId,
        q.question,
        JSON.stringify(q.options),
        q.multiple ? 1 : 0,
        now(),
      );
    return this.get(q.id) as Question;
  }

  get(id: string): Question | null {
    const row = this.db
      .prepare("SELECT * FROM questions WHERE id = ?")
      .get(id) as Row | undefined;
    return row ? toQuestion(row) : null;
  }

  pending(): Question[] {
    return (
      this.db
        .prepare(
          "SELECT * FROM questions WHERE status = 'pending' ORDER BY created_at, rowid",
        )
        .all() as Row[]
    ).map(toQuestion);
  }

  answer(
    id: string,
    answer: string,
    by: "human" | "relayed" = "human",
  ): Question {
    const res = this.db
      .prepare(
        `UPDATE questions SET status = 'answered', answer = ?, answered_at = ?,
                              answered_by = ?
         WHERE id = ? AND status = 'pending'`,
      )
      .run(answer, now(), by, id);
    if (res.changes === 0) {
      throw new Error(
        this.get(id) ? `question ${id} is answered` : `no question ${id}`,
      );
    }
    return this.get(id) as Question;
  }

  propose(
    id: string,
    p: { choices?: string[]; text?: string; answer: string; by: string },
  ): Question {
    const { by, ...rest } = p;
    const res = this.db
      .prepare(
        `UPDATE questions SET proposed_json = ?, proposed_by = ?, proposed_at = ?
         WHERE id = ? AND status = 'pending'`,
      )
      .run(JSON.stringify(rest), by, now(), id);
    if (res.changes === 0) {
      throw new Error(
        this.get(id) ? `question ${id} is answered` : `no question ${id}`,
      );
    }
    return this.get(id) as Question;
  }

  dismissThread(thread: string): Question[] {
    return (
      this.db
        .prepare(
          `UPDATE questions SET status = 'answered', answer = NULL, answered_at = ?,
                                answered_by = 'cancel'
           WHERE thread = ? AND status = 'pending' RETURNING *`,
        )
        .all(now(), thread) as Row[]
    ).map(toQuestion);
  }
}
