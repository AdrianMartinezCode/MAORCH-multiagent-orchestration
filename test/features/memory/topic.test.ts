import { describe, expect, it } from "vitest";
import {
  addNote,
  legacyLines,
  matchingNotes,
  noteText,
  removeNote,
  type Topic,
} from "../../../src/features/memory/domain/model/topic.ts";

const topic = (notes: string[]): Topic => ({
  name: "pipeline",
  description: "about pipeline",
  always: false,
  modified: null,
  notes,
});

describe("topic", () => {
  it("noteText drops the trailing msg tag", () => {
    expect(noteText("use pnpm <!-- msg:m1 -->")).toBe("use pnpm");
    expect(noteText("  plain  ")).toBe("plain");
  });

  it("legacyLines keeps every non-empty line without its bullet", () => {
    expect(legacyLines("# Head\r\n\n- one\n* two\n  prose  \n")).toEqual([
      "# Head",
      "one",
      "two",
      "prose",
    ]);
  });

  it("addNote returns a new topic with the note and its tag, input untouched", () => {
    const before = topic(["a"]);
    const after = addNote(before, "b <!-- msg:old -->", "m2");
    expect(after).not.toBe(before);
    expect(after.notes).toEqual(["a", "b <!-- msg:m2 -->"]);
    expect(before.notes).toEqual(["a"]);
  });

  it("addNote returns the same topic when the text is there", () => {
    const before = topic(["a <!-- msg:m1 -->"]);
    expect(addNote(before, "a", "m2")).toBe(before);
    expect(before.notes).toEqual(["a <!-- msg:m1 -->"]);
  });

  it("matchingNotes returns the stored lines containing the part", () => {
    const t = topic(["run tests <!-- msg:m1 -->", "other"]);
    expect(matchingNotes(t, "tests")).toEqual(["run tests <!-- msg:m1 -->"]);
    expect(matchingNotes(t, "m1")).toEqual([]);
  });

  it("removeNote removes only a single hit and never mutates the input", () => {
    const t = topic(["run tests <!-- msg:m1 -->", "run lint"]);
    const one = removeNote(t, "tests");
    expect(one.hits).toEqual(["run tests"]);
    expect(one.topic.notes).toEqual(["run lint"]);
    const two = removeNote(t, "run");
    expect(two.hits).toEqual(["run tests", "run lint"]);
    expect(two.topic).toBe(t);
    expect(removeNote(t, "nothing").topic).toBe(t);
    expect(t.notes).toEqual(["run tests <!-- msg:m1 -->", "run lint"]);
  });
});
