import type {
  SkillKey,
  SkillUserReader,
} from "../../../src/features/skills/ports/out/skill-user.reader.ts";

/** The users of each skill, given by skill id. */
export class FixedSkillUserReader implements SkillUserReader {
  /** How many times it was asked. */
  calls = 0;

  constructor(private readonly users: Record<string, string[]> = {}) {}

  usersOf(skill: SkillKey): readonly string[] {
    this.calls++;
    return this.users[skill.id] ?? [];
  }

  usersOfEach(
    skills: readonly SkillKey[],
  ): ReadonlyMap<string, readonly string[]> {
    this.calls++;
    return new Map(skills.map(({ id }) => [id, this.users[id] ?? []]));
  }
}
