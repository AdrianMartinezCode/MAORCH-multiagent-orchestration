// The users of a skill, read off the agent definitions that load.
import type { ListAgentSpecsPort } from "../../../../../core/agent/ports/in/list-agent-specs.port.ts";
import { ListAgentSpecsQuery } from "../../../../../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import { usesSkill } from "../../../domain/model/skill-use.ts";
import type {
  SkillKey,
  SkillUserReader,
} from "../../../ports/out/skill-user.reader.ts";

export class CoreSkillUserReader implements SkillUserReader {
  constructor(private readonly listSpecs: ListAgentSpecsPort) {}

  usersOf(skill: SkillKey): readonly string[] {
    return this.usersOfEach([skill]).get(skill.id) ?? [];
  }

  usersOfEach(
    skills: readonly SkillKey[],
  ): ReadonlyMap<string, readonly string[]> {
    const specs = this.listSpecs.execute(new ListAgentSpecsQuery());
    return new Map(
      skills.map((skill) => [
        skill.id,
        specs
          .filter((spec) =>
            spec.skills?.some((s) => usesSkill(s.name, spec.plugin, skill)),
          )
          .map((spec) => spec.id)
          .sort(),
      ]),
    );
  }
}
