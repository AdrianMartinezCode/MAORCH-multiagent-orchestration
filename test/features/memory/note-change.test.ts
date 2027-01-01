import { describe, expect, it } from "vitest";
import { ChangeConflictError } from "../../../src/features/memory/domain/errors/change-conflict.error.ts";
import { InvalidNoteTextError } from "../../../src/features/memory/domain/errors/invalid-note-text.error.ts";
import { NOTE_MAX } from "../../../src/features/memory/domain/model/memory-section.ts";
import {
  assertPending,
  type MemoryChange,
  proposedText,
} from "../../../src/features/memory/domain/model/note-change.ts";

const change = (status: MemoryChange["status"]): MemoryChange => ({
  id: "c1",
  agent: "coder",
  scope: "role",
  projectKey: null,
  topic: "t",
  noteId: "n_1",
  op: "delete",
  oldText: "old",
  newText: null,
  proposedBy: "x",
  proposedAt: "2027-01-01",
  status,
  decidedBy: null,
  decidedAt: null,
  reason: null,
});

const current = {
  text: "old",
  topic: "pipeline",
  notes: ["old", "taken <!-- msg:m1 -->"],
};

const refuses = (raw: string, message: string) => {
  expect(() => proposedText(raw, current)).toThrow(InvalidNoteTextError);
  expect(() => proposedText(raw, current)).toThrow(message);
};

describe("note-change", () => {
  it("assertPending refuses a change that is not pending", () => {
    expect(() => assertPending(change("pending"))).not.toThrow();
    for (const status of [
      "applied",
      "rejected",
      "replaced",
      "stale",
    ] as const) {
      expect(() => assertPending(change(status))).toThrow(ChangeConflictError);
      expect(() => assertPending(change(status))).toThrow(
        `change c1 is ${status}, not pending`,
      );
    }
  });

  it("proposedText collapses whitespace and trims", () => {
    expect(proposedText("  new \n\t text  ", current)).toBe("new text");
  });

  it("proposedText refuses empty, too long and tagged text", () => {
    refuses(" \n ", "text is empty");
    const long = NOTE_MAX + 1;
    refuses(
      "x".repeat(long),
      `the text has ${long} characters; keep it to ${NOTE_MAX}`,
    );
    refuses("new <!-- msg:m2 -->", "text may not hold a msg tag");
    refuses("new -->", "text may not hold a msg tag");
  });

  it("proposedText refuses the current text and another note's text", () => {
    refuses(" old ", "text is the note's current text");
    refuses("taken", "another note in topic 'pipeline' already says that");
  });
});
