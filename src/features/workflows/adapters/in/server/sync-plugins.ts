// Plugins are registered, switched and edited while the server runs, often by
// another process, so their shapes are brought in again every few seconds. A
// sync of unchanged plugins writes nothing.
import { SyncPluginShapesCommand } from "../../../commands/sync-plugin-shapes/sync-plugin-shapes.command.ts";
import type { SyncPluginShapesPort } from "../../../ports/in/sync-plugin-shapes.port.ts";

const EVERY_MS = 10_000;

/** Syncs at once and then on a timer; returns how to stop. */
export function startPluginShapeSync(
  sync: SyncPluginShapesPort,
  everyMs: number = EVERY_MS,
): () => void {
  let told = "";
  const tick = (): void => {
    try {
      const { changes, problems } = sync.execute(new SyncPluginShapesCommand());
      for (const { shape, change } of changes) {
        console.log(`plugin shape ${shape}: ${change}`);
      }
      const now = problems
        .map((p) => `plugin shape ${p.shape}: ${p.problem}`)
        .join("\n");
      // The same problem every few seconds would bury the log.
      if (now && now !== told) console.warn(now);
      told = now;
    } catch (e) {
      console.error(`plugin shapes: ${e}`);
    }
  };
  tick();
  const timer = setInterval(tick, everyMs);
  return () => clearInterval(timer);
}
