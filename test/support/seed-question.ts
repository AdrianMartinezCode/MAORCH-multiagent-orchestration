// Questions in the state a test or a demo needs, made and changed by the rules of
// the real ones (`Question`), so a seed cannot hold one the system would never make.
import {
  type NewProposal,
  type NewQuestion,
  Question,
} from "../../src/core/question/domain/model/question.ts";
import type { QuestionRepository } from "../../src/core/question/ports/out/question.repository.ts";

const now = () => new Date().toISOString();

/** A new pending question. */
export function seedQuestion(
  questions: QuestionRepository,
  fields: NewQuestion,
): Question {
  const question = Question.create(fields, now());
  questions.add(question);
  return question;
}

/** Answers it, with no message to the agent. */
export const resolveQuestion = (
  questions: QuestionRepository,
  id: string,
  answer: string,
): Question =>
  change(questions, id, (q) => Question.answer(q, answer, "human", now()));

/** Leaves an outside session's proposal on it, replacing the last. */
export const seedProposal = (
  questions: QuestionRepository,
  id: string,
  proposal: NewProposal,
): Question =>
  change(questions, id, (q) => Question.propose(q, proposal, now()));

function change(
  questions: QuestionRepository,
  id: string,
  rule: (question: Question) => Question | null,
): Question {
  const question = questions.get(id);
  if (!question) throw new Error(`no question ${id}`);
  const changed = rule(question);
  if (!changed) throw new Error(`question ${id} is answered`);
  questions.save(changed);
  return changed;
}
