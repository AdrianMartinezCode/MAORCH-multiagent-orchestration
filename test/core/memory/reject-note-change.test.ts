import { describe, expect, it } from "vitest";
import { RejectNoteChangeUseCase } from "../../../src/features/memory/commands/reject-note-change/reject-note-change.use-case.ts";
import { ChangeConflictError } from "../../../src/features/memory/domain/errors/change-conflict.error.ts";
import { NoteChangeNotFoundError } from "../../../src/features/memory/domain/errors/note-change-not-found.error.ts";
import { clock, FakeNoteChanges, FakeUnitOfWork, stamp } from "./fakes.ts";

function pending() {
  const changes = new FakeNoteChanges();
  const { id } = changes.propose({
    ...stamp,
    agent: "a1",
    scope: "role",
    projectKey: null,
    topic: "style",
    noteId: "n_1",
    op: "delete",
    oldText: "a",
    newText: null,
    proposedBy: "me",
  });
  const reject = new RejectNoteChangeUseCase(
    new FakeUnitOfWork(),
    changes,
    clock,
  );
  return { changes, reject, id };
}

describe("RejectNoteChangeUseCase", () => {
  it("marks the change rejected with the reason", () => {
    const { reject, id } = pending();
    expect(reject.execute({ id, reason: "no" })).toMatchObject({
      status: "rejected",
      decidedBy: "human",
      decidedAt: "2027-01-01T00:00:00.000Z",
      reason: "no",
    });
  });

  it("refuses a change that is not there", () => {
    const { reject } = pending();
    expect(() => reject.execute({ id: "none" })).toThrow(
      NoteChangeNotFoundError,
    );
  });

  it("refuses a change that is not pending", () => {
    const { changes, reject, id } = pending();
    changes.decide(id, "applied", "human", stamp.proposedAt);
    expect(() => reject.execute({ id })).toThrow(ChangeConflictError);
  });
});
