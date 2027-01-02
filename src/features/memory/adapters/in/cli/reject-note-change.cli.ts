// `memory reject <id> [--reason <text>]`: the human drops one change (ADR 0169).
import type { CliCommand } from "../../../../adapter-types.ts";
import { RejectNoteChangeCommand } from "../../../commands/reject-note-change/reject-note-change.command.ts";
import { noteChangeLine } from "./note-change-line.response.ts";

export function rejectNoteChangeCli(
  ctx: Parameters<CliCommand["run"]>[0],
  id: string,
  reason: string | undefined,
): void {
  const change = ctx.features.memory.rejectNoteChange.execute(
    new RejectNoteChangeCommand(id, reason),
  );
  ctx.out(noteChangeLine(change, reason && ` (${reason})`));
}
