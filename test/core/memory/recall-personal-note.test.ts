import { describe, expect, it } from "vitest";
import { RecallPersonalNoteQuery } from "../../../src/features/memory/queries/recall-personal-note/recall-personal-note.query.ts";
import { RecallPersonalNoteUseCase } from "../../../src/features/memory/queries/recall-personal-note/recall-personal-note.use-case.ts";
import {
  claudeNotes,
  FakePersonalNotes,
  FakeProjectRepos,
  noProject,
  noTask,
  turn,
} from "./fakes.ts";

const setup = () =>
  new RecallPersonalNoteUseCase(
    new FakePersonalNotes(),
    noTask,
    new FakeProjectRepos(),
  );

describe("RecallPersonalNoteUseCase", () => {
  it("returns the note of the turn's repo", () => {
    const result = setup().execute(new RecallPersonalNoteQuery(turn, "style"));
    expect(result).toEqual(claudeNotes.notes[0]);
  });

  it("refuses a turn without a project before checking the name", () => {
    expect(() =>
      setup().execute(new RecallPersonalNoteQuery(noProject, "../x")),
    ).toThrow(/^this turn has no project/);
  });

  it("refuses a bad name", () => {
    expect(() =>
      setup().execute(new RecallPersonalNoteQuery(turn, "../x")),
    ).toThrow(/^bad topic '..\/x'/);
  });

  it("lists the files when the note is missing", () => {
    expect(() =>
      setup().execute(new RecallPersonalNoteQuery(turn, "nope")),
    ).toThrow(/^no claude note 'nope.md'; notes: style.md$/);
  });
});
