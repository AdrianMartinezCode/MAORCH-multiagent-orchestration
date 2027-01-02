import { describe, expect, it } from "vitest";
import { askedQuestion } from "../../../src/core/task/domain/model/task-event.ts";
import { aTaskEvent } from "../fakes/a-task-event.ts";

const state = (data: Record<string, unknown>) =>
  aTaskEvent({ type: "task.state", data });

describe("askedQuestion", () => {
  it("gives the question of the last state event", () => {
    const events = [state({ question: "old?" }), state({ question: "new?" })];
    expect(askedQuestion(events)).toBe("new?");
  });

  it("ignores the question of an earlier state event", () => {
    const events = [state({ question: "old?" }), state({ state: "working" })];
    expect(askedQuestion(events)).toBeUndefined();
  });

  it("ignores events of other types", () => {
    const events = [
      state({ question: "which?" }),
      aTaskEvent({ type: "message", data: { question: "not this?" } }),
    ];
    expect(askedQuestion(events)).toBe("which?");
  });

  it("gives undefined when the question is not a string", () => {
    expect(askedQuestion([state({ question: 1 })])).toBeUndefined();
  });
});
