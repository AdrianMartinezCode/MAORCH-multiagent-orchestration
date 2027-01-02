// The sync of the default shapes at the server's start: it never stops the
// start, and says something only when something changed or went wrong.
import { SyncDefaultShapesCommand } from "../../../commands/sync-default-shapes/sync-default-shapes.command.ts";
import type { SyncDefaultShapesPort } from "../../../ports/in/sync-default-shapes.port.ts";

export function syncDefaultsAtStart(sync: SyncDefaultShapesPort): void {
  try {
    const { defaults, problems } = sync.execute(new SyncDefaultShapesCommand());
    const changed = defaults
      .filter((d) => d.changes.length > 0)
      .map((d) => `${d.name} v${d.version} (${d.changes.join(", ")})`);
    if (changed.length > 0) {
      console.log(`default shapes: ${changed.join("; ")}`);
    }
    for (const { problem } of problems) {
      console.warn(`default shapes: ${problem}`);
    }
  } catch (e) {
    console.warn(`default shapes: not synced: ${(e as Error).message}`);
  }
}
