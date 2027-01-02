import { DomainError } from "../../../../core/shared/domain.error.ts";
import type { SkillScope } from "../model/skill-scope.ts";

/** The name is in use where the new skill would go. */
export class SkillNameTakenError extends DomainError {
  override readonly name = "SkillNameTakenError";
  readonly kind = "conflict";

  /** `scope` is that of the skill that has the name. */
  constructor(name: string, scope: SkillScope) {
    super(
      `The skill name \`${name}\` is taken in the scope \`${scope}\`; choose another name.`,
    );
  }
}
