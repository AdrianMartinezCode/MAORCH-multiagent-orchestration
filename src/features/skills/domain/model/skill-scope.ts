// Where a skill belongs (docs/plan/skill-store/epics.md, "Version and files").

export type SkillScope = "global" | `plugin:${string}` | `project:${string}`;

const WELL_FORMED = /^(global|(plugin|project):\S(.*\S)?)$/;

/** `global`, or a plugin or project id with no space around it. */
export function isSkillScope(text: string): text is SkillScope {
  return WELL_FORMED.test(text);
}
