import type { AgentFolder } from "./agent-folder.ts";
import type { AgentSpec } from "./agent-spec.ts";

/** An agent folder as a list shows it: its spec, or why it does not load. */
export type AgentListing = AgentFolder & {
  /** Set for a plugin's agent, also when it does not load. */
  readonly pluginId?: string;
} & (
    | { readonly spec: AgentSpec; readonly error?: never }
    /** The thrown value: each entry point words it itself. */
    | { readonly spec?: never; readonly error: unknown }
  );

export const AgentListing = {
  /** `folder` with what loading it gave; copies its fields, so no reader goes along. */
  of(
    {
      id,
      dir,
      memoryRoot,
      pluginId,
    }: AgentFolder & { readonly pluginId?: string | undefined },
    loaded: { spec: AgentSpec } | { error: unknown },
  ): AgentListing {
    return { id, dir, memoryRoot, ...(pluginId && { pluginId }), ...loaded };
  },
};
