import { describe, expect, it } from "vitest";
import { ListNoteChangesUseCase } from "../../../src/features/memory/queries/list-note-changes/list-note-changes.use-case.ts";
import { FakeNoteChanges, stamp } from "./fakes.ts";

describe("ListNoteChangesUseCase", () => {
  it("lists only pending changes, or every change when all is asked", () => {
    const changes = new FakeNoteChanges();
    for (const [id, noteId] of [
      ["c1", "n_1"],
      ["c2", "n_2"],
    ] as const) {
      changes.propose({
        ...stamp,
        id,
        agent: "a1",
        scope: "role",
        projectKey: null,
        topic: "style",
        noteId,
        op: "delete",
        oldText: "a",
        newText: null,
        proposedBy: "me",
      });
    }
    changes.decide("c1", "rejected", "human", stamp.proposedAt);
    const list = new ListNoteChangesUseCase(changes);
    expect(list.execute({ all: false }).map((c) => c.id)).toEqual(["c2"]);
    expect(list.execute({ all: true }).map((c) => c.id)).toEqual(["c2", "c1"]);
  });
});
