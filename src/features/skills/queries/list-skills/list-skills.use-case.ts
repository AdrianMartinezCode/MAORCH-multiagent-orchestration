// `list-skills`: the summaries a filter allows, each with the agents that list
// it. Archived ones are left out unless asked for.
import type { SkillListing } from "../../domain/model/skill-detail.ts";
import type { ListSkillsPort } from "../../ports/in/list-skills.port.ts";
import type { SkillRepository } from "../../ports/out/skill.repository.ts";
import type { SkillUserReader } from "../../ports/out/skill-user.reader.ts";
import type { ListSkillsQuery } from "./list-skills.query.ts";

export class ListSkillsUseCase implements ListSkillsPort {
  constructor(
    private readonly skills: Pick<SkillRepository, "list">,
    private readonly users: Pick<SkillUserReader, "usersOfEach">,
  ) {}

  execute({ filter }: ListSkillsQuery): readonly SkillListing[] {
    const { agent, all, ...stored } = filter;
    const status = stored.status ?? (all ? undefined : "active");
    const found = this.skills.list({
      ...stored,
      ...(status && { status }),
    });
    const users = this.users.usersOfEach(found.map((s) => s.skill));
    const listed = found.map((summary) => ({
      ...summary,
      usedBy: users.get(summary.skill.id) ?? [],
    }));
    return agent === undefined
      ? listed
      : listed.filter((s) => s.usedBy.includes(agent));
  }
}
