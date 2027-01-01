// `memory confirm <id>`: the human applies one proposed change (ADR 0169).
import type { CliCommand } from "../../../../adapter-types.ts";
import { ConfirmNoteChangeCommand } from "../../../commands/confirm-note-change/confirm-note-change.command.ts";
import { noteChangeLine } from "./note-change-line.response.ts";

export function confirmNoteChangeCli(
  ctx: Parameters<CliCommand["run"]>[0],
  memoryRoot: string,
  id: string,
): void {
  const change = ctx.features.memory.confirmNoteChange.execute(
    new ConfirmNoteChangeCommand(memoryRoot, id),
  );
  ctx.out(noteChangeLine(change));
}
