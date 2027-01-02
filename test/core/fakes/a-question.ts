import type { Question } from "../../../src/core/question/domain/model/question.ts";

export function aQuestion(over: Partial<Question> = {}): Question {
  return {
    id: "q1",
    agent: "worker",
    thread: "chat",
    messageId: "m1",
    question: "which?",
    options: [],
    multiple: false,
    status: "pending",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}
