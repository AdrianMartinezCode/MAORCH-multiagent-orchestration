import type { PluginLoad } from "../../domain/model/plugin-manifest.ts";

/** The plugins this server loads, read fresh on every call (ADR 0154). */
export interface PluginRepository {
  /** The plugins whose manifest loaded, and an error per root that did not (ADR 0154). */
  all(): PluginLoad;
}
