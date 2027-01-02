// `memory --claude [<path>]`: the human's Claude Code notes for one repo
// (ADR 0151). Read only.
import type { CliCommand } from "../../../../adapter-types.ts";
import { GetPersonalNotesQuery } from "../../../queries/get-personal-notes/get-personal-notes.query.ts";
import { personalNoteLines } from "./personal-note-lines.response.ts";

export function getPersonalNotesCli(
  ctx: Parameters<CliCommand["run"]>[0],
  repo: string,
): void {
  const notes = ctx.features.memory.getPersonalNotes.execute(
    new GetPersonalNotesQuery(repo),
  );
  if (ctx.json) {
    ctx.out(JSON.stringify(notes, null, 2));
    return;
  }
  ctx.out(`Claude notes for ${notes.project} in ${notes.dir}`);
  for (const l of personalNoteLines(notes, "  ")) ctx.out(l);
}
