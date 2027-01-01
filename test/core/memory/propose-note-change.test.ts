import { describe, expect, it } from "vitest";
import { ProposeNoteChangeUseCase } from "../../../src/features/memory/commands/propose-note-change/propose-note-change.use-case.ts";
import { InvalidNoteTextError } from "../../../src/features/memory/domain/errors/invalid-note-text.error.ts";
import { NoteNotFoundError } from "../../../src/features/memory/domain/errors/note-not-found.error.ts";
import { clock, ids, topic } from "./fakes.ts";
import { noteWorld, oneNote } from "./note-fakes.ts";

const command = { memoryRoot: "/mem", proposedBy: "me", agent: "a1" };

describe("ProposeNoteChangeUseCase", () => {
  it("stores an edit with the old and the collapsed new text", () => {
    const { changes, find, noteId } = oneNote();
    const propose = new ProposeNoteChangeUseCase(changes, find, ids, clock);
    const change = { op: "edit" as const, text: " new \n text " };
    expect(propose.execute({ ...command, noteId, change })).toMatchObject({
      id: "mc_abc123",
      proposedAt: "2027-01-01T00:00:00.000Z",
      oldText: "old",
      newText: "new text",
      proposedBy: "me",
      status: "pending",
    });
  });

  it("refuses a note that is not there", () => {
    const { changes, find } = oneNote();
    const propose = new ProposeNoteChangeUseCase(changes, find, ids, clock);
    const change = { op: "delete" as const };
    expect(() =>
      propose.execute({ ...command, noteId: "n_none", change }),
    ).toThrow(NoteNotFoundError);
  });

  it("refuses a change to the read-only legacy topic", () => {
    const { topics, changes, list, find } = noteWorld();
    topics.legacy.set("/agents/a1", {
      ...topic("legacy", ["a"]),
      readOnly: true,
    });
    const noteId = list.execute({ ...command, filter: {} })[0]?.note.id ?? "";
    const propose = new ProposeNoteChangeUseCase(changes, find, ids, clock);
    const change = { op: "delete" as const };
    expect(() => propose.execute({ ...command, noteId, change })).toThrow(
      "topic 'legacy' is read-only (the old MEMORY.md)",
    );
    expect(changes.stored).toEqual([]);
  });

  it.each([
    ["  ", "text is empty"],
    ["x".repeat(100_000), "the text has 100000 characters; keep it to "],
    ["a <!-- b", "text may not hold a msg tag"],
    ["a --> b", "text may not hold a msg tag"],
    ["old", "text is the note's current text"],
    ["other", "another note in topic 'style' already says that"],
  ])("refuses the edit text %#", (text, message) => {
    const { changes, find, noteId } = oneNote();
    const propose = new ProposeNoteChangeUseCase(changes, find, ids, clock);
    const run = () =>
      propose.execute({ ...command, noteId, change: { op: "edit", text } });
    expect(run).toThrow(InvalidNoteTextError);
    expect(run).toThrow(message);
  });
});
