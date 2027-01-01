// What loading a plugin would say, without registering it.
import { UnknownPluginError } from "../errors/unknown-plugin.error.ts";
import { type Inspection, type PluginIssue, shownIssue } from "./inspection.ts";
import { overlapWarnings } from "./overlap.ts";
import type { Trust } from "./plugin.ts";

export type Validation = {
  /** The manifest's id, null when plugin.md does not load. */
  id: string | null;
  path: string;
  agents: string[];
  errors: PluginIssue[];
  /** Things worth a look that never stop a registration (ADR 0165). */
  warnings: PluginIssue[];
  trust: Trust;
};

/** A target is a registered id or a folder that is there. */
export function requireTarget(target: string, known: boolean): void {
  if (known) return;
  throw new UnknownPluginError(
    `'${target}' is neither a registered plugin nor a folder`,
  );
}

/** `trust` is null when the folder is gone. */
export const validationOf = (
  path: string,
  found: Inspection,
  coreAgents: string[],
  trust: Trust | null,
): Validation => ({
  id: found.manifest?.id ?? null,
  path,
  agents: found.agents,
  errors: found.errors.map(shownIssue),
  warnings: overlapWarnings(found.agents, coreAgents),
  trust: trust ?? "none",
});
