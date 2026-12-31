// Questions an agent asks the human (ADR 0055): pending until answered.

import type { Question } from "../../domain/model/question.ts";

export interface QuestionRepository {
  /** Stores a new question; a taken id throws. */
  add(question: Question): void;
  get(id: string): Question | null;
  /** Replaces the stored question; an unknown id changes nothing. */
  save(question: Question): void;
  /** Oldest first. */
  pending(): Question[];
  /** The thread's pending questions, oldest first. */
  pendingOfThread(thread: string): Question[];
}
