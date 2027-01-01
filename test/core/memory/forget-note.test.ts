import { describe, expect, it } from "vitest";
import { ForgetNoteCommand } from "../../../src/features/memory/commands/forget-note/forget-note.command.ts";
import { ForgetNoteUseCase } from "../../../src/features/memory/commands/forget-note/forget-note.use-case.ts";
import { clock, FakeTopics, noTask, ROLE, topic, turn } from "./fakes.ts";

const setup = () => {
  const topics = new FakeTopics();
  topics.put(ROLE, topic("ci", ["run lint", "run tests"]));
  return { topics, useCase: new ForgetNoteUseCase(topics, noTask, clock) };
};

describe("ForgetNoteUseCase", () => {
  it("removes the one matching note", () => {
    const { topics, useCase } = setup();
    const result = useCase.execute(
      new ForgetNoteCommand(turn, "role", "ci", "lint"),
    );
    expect(result).toEqual({ notes: 1 });
    expect(topics.written[0]?.topic.notes).toEqual(["run tests"]);
  });

  it("refuses an unknown topic", () => {
    const { useCase } = setup();
    expect(() =>
      useCase.execute(new ForgetNoteCommand(turn, "role", "db", "lint")),
    ).toThrow(/^no role topic 'db'$/);
  });

  it("refuses text no note contains", () => {
    const { useCase } = setup();
    expect(() =>
      useCase.execute(new ForgetNoteCommand(turn, "role", "ci", "deploy")),
    ).toThrow(/^no note in 'ci' contains 'deploy'$/);
  });

  it("refuses text several notes contain", () => {
    const { topics, useCase } = setup();
    expect(() =>
      useCase.execute(new ForgetNoteCommand(turn, "role", "ci", "run")),
    ).toThrow('2 notes match; quote more of one: "run lint", "run tests"');
    expect(topics.written).toEqual([]);
  });
});
