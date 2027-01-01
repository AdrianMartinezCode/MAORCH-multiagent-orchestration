import { describe, expect, it } from "vitest";
import { GetPersonalNotesQuery } from "../../../src/features/memory/queries/get-personal-notes/get-personal-notes.query.ts";
import { GetPersonalNotesUseCase } from "../../../src/features/memory/queries/get-personal-notes/get-personal-notes.use-case.ts";
import { claudeNotes, FakePersonalNotes } from "./fakes.ts";

describe("GetPersonalNotesUseCase", () => {
  it("returns the notes of the repo asked for", () => {
    const reader = new FakePersonalNotes();
    const result = new GetPersonalNotesUseCase(reader).execute(
      new GetPersonalNotesQuery("/repo"),
    );
    expect(result).toEqual(claudeNotes);
    expect(reader.asked).toEqual(["/repo"]);
  });
});
