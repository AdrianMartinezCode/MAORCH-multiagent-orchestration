import { describe, expect, it } from "vitest";
import { RememberNoteCommand } from "../../../src/features/memory/commands/remember-note/remember-note.command.ts";
import { RememberNoteUseCase } from "../../../src/features/memory/commands/remember-note/remember-note.use-case.ts";
import {
  clock,
  FakeTopics,
  noProject,
  noTask,
  PROJECT,
  ROLE,
  topic,
  turn,
} from "./fakes.ts";

const setup = () => {
  const topics = new FakeTopics();
  return { topics, useCase: new RememberNoteUseCase(topics, noTask, clock) };
};

describe("RememberNoteUseCase", () => {
  it("adds the note with its tag", () => {
    const { topics, useCase } = setup();
    const result = useCase.execute(
      new RememberNoteCommand(turn, "role", "ci", " run \n lint ", {
        description: "CI",
        tag: "m1",
      }),
    );
    expect(result).toEqual({ added: true, notes: 1 });
    expect(topics.written[0]?.dir).toBe(ROLE);
    expect(topics.written[0]?.topic.notes).toEqual([
      "run lint <!-- msg:m1 -->",
    ]);
  });

  it("refuses a new topic without a description", () => {
    const { topics, useCase } = setup();
    expect(() =>
      useCase.execute(new RememberNoteCommand(turn, "role", "ci", "x")),
    ).toThrow(/^topic 'ci' is new; give it a description$/);
    expect(topics.written).toEqual([]);
  });

  it("refuses a note over 300 characters", () => {
    const { useCase } = setup();
    const command = new RememberNoteCommand(
      turn,
      "role",
      "ci",
      "x".repeat(301),
    );
    expect(() => useCase.execute(command)).toThrow(
      /^the note has 301 characters; keep it to 300$/,
    );
  });

  it("refuses a new note in a full topic", () => {
    const { topics, useCase } = setup();
    topics.put(
      ROLE,
      topic(
        "ci",
        Array.from({ length: 30 }, (_, i) => `n${i}`),
      ),
    );
    expect(() =>
      useCase.execute(new RememberNoteCommand(turn, "role", "ci", "x")),
    ).toThrow(/^topic 'ci' has 30 notes; forget or merge some first$/);
  });

  it("does not write a note saved before", () => {
    const { topics, useCase } = setup();
    topics.put(ROLE, topic("ci", ["x"]));
    const result = useCase.execute(
      new RememberNoteCommand(turn, "role", "ci", "x"),
    );
    expect(result).toEqual({ added: false, notes: 1 });
    expect(topics.written).toEqual([]);
  });

  it("writes a note saved before when description or always is given", () => {
    const { topics, useCase } = setup();
    topics.put(ROLE, topic("ci", ["x"]));
    const result = useCase.execute(
      new RememberNoteCommand(turn, "role", "ci", "x", { always: true }),
    );
    expect(result).toEqual({ added: false, notes: 1 });
    expect(topics.written[0]?.topic.always).toBe(true);
  });

  it("creates the project folder only when writing", () => {
    const { topics, useCase } = setup();
    expect(() =>
      useCase.execute(new RememberNoteCommand(turn, "project", "ci", "x")),
    ).toThrow("is new");
    expect(topics.created).toEqual([]);
    useCase.execute(
      new RememberNoteCommand(turn, "project", "ci", "x", {
        description: "CI",
      }),
    );
    expect(topics.created).toEqual([PROJECT]);
  });

  it("refuses a bad topic name and the legacy topic", () => {
    const { useCase } = setup();
    expect(() =>
      useCase.execute(new RememberNoteCommand(turn, "role", "Bad Name", "x")),
    ).toThrow(/^bad topic name 'Bad Name'/);
    expect(() =>
      useCase.execute(new RememberNoteCommand(turn, "role", "legacy", "x")),
    ).toThrow(/^topic 'legacy' is read-only/);
  });

  it("refuses project scope without a project", () => {
    const { useCase } = setup();
    expect(() =>
      useCase.execute(
        new RememberNoteCommand(noProject, "project", "Bad Name", "x"),
      ),
    ).toThrow(/^this turn has no project; use scope role/);
  });
});
