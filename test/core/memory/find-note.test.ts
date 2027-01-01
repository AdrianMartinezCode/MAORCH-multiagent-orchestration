import { describe, expect, it } from "vitest";
import { ROLE } from "./fakes.ts";
import { oneNote } from "./note-fakes.ts";

describe("FindNoteUseCase", () => {
  it("finds a note with its stored line and folder", () => {
    const { find, noteId } = oneNote();
    const found = find.execute({ memoryRoot: "/mem", agent: "a1", noteId });
    expect(found).toMatchObject({ line: "old <!-- msg:m1 -->", dir: ROLE });
  });

  it("returns null for an id that no note has", () => {
    const { find } = oneNote();
    const query = { memoryRoot: "/mem", agent: "a1", noteId: "n_none" };
    expect(find.execute(query)).toBeNull();
  });
});
