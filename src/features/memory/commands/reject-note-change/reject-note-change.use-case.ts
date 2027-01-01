// The human's Reject: marks a pending change rejected; the notes stay as they
// are (ADR 0169).

import type { Clock } from "../../../../core/shared/clock.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { NoteChangeNotFoundError } from "../../domain/errors/note-change-not-found.error.ts";
import {
  assertPending,
  type MemoryChange,
} from "../../domain/model/note-change.ts";
import type { RejectNoteChangePort } from "../../ports/in/reject-note-change.port.ts";
import type { NoteChangeRepository } from "../../ports/out/note-change.repository.ts";
import type { RejectNoteChangeCommand } from "./reject-note-change.command.ts";

export class RejectNoteChangeUseCase implements RejectNoteChangePort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly noteChanges: Pick<NoteChangeRepository, "get" | "decide">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ id, reason }: RejectNoteChangeCommand): MemoryChange {
    return this.unitOfWork.run(() => {
      const change = this.noteChanges.get(id);
      if (!change) throw new NoteChangeNotFoundError(id);
      assertPending(change);
      const at = new Date(this.clock.now()).toISOString();
      return this.noteChanges.decide(id, "rejected", "human", at, reason);
    });
  }
}
