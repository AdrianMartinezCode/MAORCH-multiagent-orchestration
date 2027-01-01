// The team block of an agent's instructions (ADR 0096): the lead sees its team,
// charter and members; a member sees one line. Built from the folders each time a
// spec is loaded, so an edit to `team.md` applies on the next turn.

import type { AgentId } from "./agent-id.ts";
import type { Team } from "./team.ts";

/** The members whose description the block of `self` shows: the lead's others. */
export const describedMembers = (team: Team, self: AgentId): AgentId[] =>
  self === team.lead ? team.members.filter((m) => m !== self) : [];

/**
 * The block for `self`, a member of `team`; `descriptions` holds those of
 * `describedMembers` that have one.
 */
export function teamContext(
  team: Team,
  self: AgentId,
  descriptions: ReadonlyMap<AgentId, string>,
): string {
  const address = `team:${team.id}`;
  if (self !== team.lead) {
    return `## Your team\nYou are in ${team.name} (\`${address}\`); its lead is \`${team.lead}\`.`;
  }
  const members = describedMembers(team, self).map((m) => {
    const text = descriptions.get(m);
    return text ? `- \`${m}\`: ${text}` : `- \`${m}\``;
  });
  return [
    `## Your team: ${team.name} (${address})`,
    `You lead this team: what is addressed to \`${address}\` comes to you. Hand each step to a member with create_task.`,
    "",
    team.charter.trim(),
    "",
    "Members:",
    ...members,
  ].join("\n");
}
