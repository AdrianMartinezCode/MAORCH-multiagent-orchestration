// `memory import`: moves each agent's old MEMORY.md into scoped `imported`
// topics (ADR 0125).
import type { CliCommand } from "../../../../adapter-types.ts";
import { ImportNotesCommand } from "../../../commands/import-notes/import-notes.command.ts";

export function importNotesCli(
  ctx: Parameters<CliCommand["run"]>[0],
  memoryRoot: string,
  { agent, dryRun }: { agent?: string; dryRun: boolean },
): void {
  const { importNotes } = ctx.features.memory;
  const planned = importNotes.execute(
    new ImportNotesCommand(memoryRoot, {
      ...(agent !== undefined && { agent }),
      dryRun: true,
    }),
  );
  // One agent at a time, so a later failure leaves the earlier lines on screen.
  for (const next of planned) {
    const done = dryRun
      ? [next]
      : importNotes.execute(
          new ImportNotesCommand(memoryRoot, {
            agent: next.agent,
            dryRun: false,
          }),
        );
    for (const { agent: id, plan } of done) {
      const counts = [
        `role: ${plan.role.length}`,
        ...plan.projects.map((p) => `${p.key}: ${p.notes.length}`),
      ].join(", ");
      ctx.out(
        `${id}: ${counts}; ${dryRun ? "would delete" : "deleted"} ${plan.file}`,
      );
    }
  }
  if (planned.length === 0) ctx.out("no old MEMORY.md to import");
}
