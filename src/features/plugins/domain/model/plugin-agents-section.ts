// The `## This workspace's plugin` section of a core agent's context (ADR 0164,
// 0132). A plugin's own agent, or no agent to name, shows nothing.
import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";

const LEAD_HINT =
  "You may hand a step to one of them when it fits better than a team member.";

/** The section for `agents`, those of the plugins that hold the workspace, or "". */
export function pluginAgentsSection(
  spec: AgentSpec,
  agents: readonly Pick<AgentSpec, "id" | "description">[],
): string {
  if (spec.plugin || agents.length === 0) return "";
  // One section per plugin: an agent id is `<plugin>.<agent>`.
  const byPlugin = new Map<string, Pick<AgentSpec, "id" | "description">[]>();
  for (const a of agents) {
    const id = a.id.slice(0, a.id.indexOf("."));
    byPlugin.set(id, [...(byPlugin.get(id) ?? []), a]);
  }
  return [...byPlugin]
    .map(([id, list]) =>
      [
        `## This workspace's plugin: ${id}`,
        ...list.map((a) => `- \`${a.id}\`: ${a.description}`),
        ...(spec.teamRole === "lead" ? [LEAD_HINT] : []),
      ].join("\n"),
    )
    .join("\n\n");
}
