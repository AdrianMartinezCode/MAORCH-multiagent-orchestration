// Questions an agent asks the human (ADR 0055): pending until answered.

import type { NewQuestion, Question } from "../../domain/model/question.ts";

export interface QuestionRepository {
  /** Stores a new question; a taken id throws. Becomes `add` once the callers are switched. */
  insert(question: Question): void;
  get(id: string): Question | null;
  /** Replaces the stored question; an unknown id changes nothing. */
  save(question: Question): void;
  /** Oldest first. */
  pending(): Question[];
  /** The thread's pending questions, oldest first. */
  pendingOfThread(thread: string): Question[];

  // The four below hold rules that are now the entity's. They go when the
  // callers are switched.
  add(q: NewQuestion): Question;
  /** pending → answered, by the human unless `by` says a trusted relay (ADR 0146). Throws when not pending. */
  answer(id: string, answer: string, by?: "human" | "relayed"): Question;
  /** Stores a relayed answer on a pending question, replacing the last. Throws when not pending. */
  propose(
    id: string,
    p: { choices?: string[]; text?: string; answer: string; by: string },
  ): Question;
  /** The thread's pending questions → answered with nothing; returns them. */
  dismissThread(thread: string): Question[];
}
