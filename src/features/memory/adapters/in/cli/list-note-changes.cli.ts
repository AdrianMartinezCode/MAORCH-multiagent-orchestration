// `memory changes [--all]`: what outside sessions proposed (ADR 0169).
import type { CliCommand } from "../../../../adapter-types.ts";
import { ListNoteChangesQuery } from "../../../queries/list-note-changes/list-note-changes.query.ts";
import { noteChangeLine } from "./note-change-line.response.ts";

export function listNoteChangesCli(
  ctx: Parameters<CliCommand["run"]>[0],
  all: boolean,
): void {
  const changes = ctx.features.memory.listNoteChanges.execute(
    new ListNoteChangesQuery(all),
  );
  if (ctx.json) {
    ctx.out(JSON.stringify(changes, null, 2));
    return;
  }
  if (changes.length === 0) ctx.out("no pending memory changes");
  for (const c of changes) {
    ctx.out(`${noteChangeLine(c)} (by ${c.proposedBy})`);
  }
}
