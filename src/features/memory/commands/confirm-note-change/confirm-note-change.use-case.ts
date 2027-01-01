// The human's Confirm: applies exactly the stored change once (ADR 0169). The
// note is read again first; when it is gone or says something else than the
// change's old text, the change becomes `stale` and the file is not touched.

import type { Clock } from "../../../../core/shared/clock.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { ChangeConflictError } from "../../domain/errors/change-conflict.error.ts";
import { NoteChangeNotFoundError } from "../../domain/errors/note-change-not-found.error.ts";
import type { MemoryChange } from "../../domain/model/note-change.ts";
import { rewriteNote } from "../../domain/model/topic.ts";
import type { ConfirmNoteChangePort } from "../../ports/in/confirm-note-change.port.ts";
import type { FindNotePort } from "../../ports/in/find-note.port.ts";
import type { NoteChangeRepository } from "../../ports/out/note-change.repository.ts";
import type { TopicRepository } from "../../ports/out/topic.repository.ts";
import { FindNoteQuery } from "../../queries/find-note/find-note.query.ts";
import type { ConfirmNoteChangeCommand } from "./confirm-note-change.command.ts";

export class ConfirmNoteChangeUseCase implements ConfirmNoteChangePort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly noteChanges: Pick<NoteChangeRepository, "get" | "decide">,
    private readonly topics: Pick<TopicRepository, "writeTopic">,
    private readonly findNote: FindNotePort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ memoryRoot, id }: ConfirmNoteChangeCommand): MemoryChange {
    const out = this.unitOfWork.run(() => {
      const change = this.noteChanges.get(id);
      if (!change) throw new NoteChangeNotFoundError(id);
      if (change.status !== "pending") {
        throw new ChangeConflictError(
          `change ${id} is ${change.status}, not pending`,
        );
      }
      const found = this.findNote.execute(
        new FindNoteQuery(memoryRoot, change.agent, change.noteId),
      );
      const now = () => new Date(this.clock.now());
      const stale = (why: string) => ({
        stale: true as const,
        change: this.noteChanges.decide(
          id,
          "stale",
          "human",
          now().toISOString(),
          why,
        ),
      });
      if (!found || found.note.text !== change.oldText) {
        return stale("the note changed since the proposal");
      }
      const text = change.op === "delete" ? null : (change.newText ?? "");
      const topic = rewriteNote(found.topic, found.line, text);
      if (!topic) return stale("another note in the topic now says that");
      this.topics.writeTopic(found.dir, topic, now());
      return {
        stale: false as const,
        change: this.noteChanges.decide(
          id,
          "applied",
          "human",
          now().toISOString(),
        ),
      };
    });
    // Refused outside the unit of work: the mark must not roll back.
    if (out.stale) {
      throw new ChangeConflictError(
        `change ${id} is stale: ${out.change.reason}; the note was not changed`,
      );
    }
    return out.change;
  }
}
