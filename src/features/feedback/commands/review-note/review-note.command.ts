import type { NewApproval } from "../../../../core/approval/domain/model/approval.ts";
import type { AmendMemory } from "../../domain/model/proposed-note.ts";

export class ReviewNoteCommand {
  constructor(
    readonly action: AmendMemory,
    /** The asking call: who proposes, where, and the key a grant covers. */
    readonly call: Pick<NewApproval, "agent" | "thread" | "messageId" | "key">,
    readonly memoryRoot: string,
  ) {}
}
