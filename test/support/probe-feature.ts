// A feature made for tests of tools offered by turn: `gated_probe` has an
// `offeredIn`, `plain_probe` has none.

import { installRegistry } from "../../src/features/registry.ts";
import type { FeatureAction, FeatureTool } from "../../src/features/types.ts";
import { FEATURES } from "../../src/main/feature-list.ts";

/** Installs the probe tools; `ran` lists the executed calls, `remove` undoes. */
export function installProbes() {
  const ran: string[] = [];
  const probe = (name: string): FeatureTool => ({
    name,
    kind: name,
    description: name,
    inputSchema: { type: "object", properties: {} },
    toAction: () => ({ action: { kind: name } as unknown as FeatureAction }),
    term: () => [name],
    execute: () => {
      ran.push(name);
      return `${name} ran`;
    },
  });
  const gated: FeatureTool = {
    ...probe("gated_probe"),
    // Only in the thread named after the turn's agent.
    offeredIn: (_repositories, turn) =>
      turn.thread === `offered-to-${turn.agent}`,
  };
  installRegistry([
    ...FEATURES,
    { id: "probe", tools: [gated, probe("plain_probe")] },
  ]);
  return { ran, remove: () => installRegistry(FEATURES) };
}
