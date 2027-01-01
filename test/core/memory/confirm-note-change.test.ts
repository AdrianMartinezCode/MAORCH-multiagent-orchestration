import { describe, expect, it } from "vitest";
import { ConfirmNoteChangeUseCase } from "../../../src/features/memory/commands/confirm-note-change/confirm-note-change.use-case.ts";
import { ChangeConflictError } from "../../../src/features/memory/domain/errors/change-conflict.error.ts";
import { NoteChangeNotFoundError } from "../../../src/features/memory/domain/errors/note-change-not-found.error.ts";
import { clock, FakeUnitOfWork, ROLE, stamp, topic } from "./fakes.ts";
import { oneNote } from "./note-fakes.ts";

function proposed(newText: string | null) {
  const world = oneNote();
  const { id } = world.changes.propose({
    ...stamp,
    agent: "a1",
    scope: "role",
    projectKey: null,
    topic: "style",
    noteId: world.noteId,
    op: newText === null ? "delete" : "edit",
    oldText: "old",
    newText,
    proposedBy: "me",
  });
  const work = new FakeUnitOfWork();
  const confirm = new ConfirmNoteChangeUseCase(
    work,
    world.changes,
    world.topics,
    world.find,
    clock,
  );
  return { ...world, work, confirm, command: { memoryRoot: "/mem", id } };
}

describe("ConfirmNoteChangeUseCase", () => {
  it("deletes the note and marks the change applied", () => {
    const { topics, confirm, command } = proposed(null);
    expect(confirm.execute(command)).toMatchObject({
      status: "applied",
      decidedBy: "human",
    });
    expect(topics.readTopic(ROLE, "style")?.notes).toEqual(["other"]);
  });

  it("edits the note and keeps its msg tag", () => {
    const { topics, confirm, command } = proposed("new");
    confirm.execute(command);
    expect(topics.readTopic(ROLE, "style")?.notes).toEqual([
      "new <!-- msg:m1 -->",
      "other",
    ]);
  });

  it("refuses a change that is not there", () => {
    const { confirm, command } = proposed(null);
    expect(() => confirm.execute({ ...command, id: "none" })).toThrow(
      NoteChangeNotFoundError,
    );
  });

  it("refuses a change that is not pending", () => {
    const { changes, confirm, command } = proposed(null);
    changes.decide(command.id, "rejected", "human", stamp.proposedAt);
    const run = () => confirm.execute(command);
    expect(run).toThrow(ChangeConflictError);
    expect(run).toThrow(`change ${command.id} is rejected, not pending`);
  });

  it.each([
    [["moved"], "the note changed since the proposal"],
    [["old", "new"], "another note in the topic now says that"],
  ])("commits the change as stale, then refuses %#", (notes, reason) => {
    const { topics, changes, work, confirm, command } = proposed("new");
    topics.put(ROLE, topic("style", notes));
    expect(() => confirm.execute(command)).toThrow(
      new ChangeConflictError(
        `change ${command.id} is stale: ${reason}; the note was not changed`,
      ),
    );
    expect(work.outcomes).toEqual(["returned"]);
    expect(changes.get(command.id)).toMatchObject({ status: "stale", reason });
    expect(topics.written).toEqual([]);
  });
});
