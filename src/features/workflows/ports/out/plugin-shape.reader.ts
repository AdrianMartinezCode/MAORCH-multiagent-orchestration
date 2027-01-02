import type { PluginShapes } from "../../domain/model/plugin-shape.ts";

export interface PluginShapeReader {
  /** Every plugin the server loads now. */
  all(): readonly PluginShapes[];
  /** The plugin in the repo `repo`, registered or not; null when it does not load. */
  of(repo: string): PluginShapes | null;
}
