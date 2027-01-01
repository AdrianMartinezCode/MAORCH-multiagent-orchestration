import type { AgentConfigError } from "../../../../core/shared/agent-config.error.ts";
import type { Profile } from "../../domain/model/profile.ts";

export interface ProfileRepository {
  /** Every eval profile, read fresh on each call. */
  all(): Profile[];
  /** `all()`, with the errors of the profile files that did not load. */
  load(): { profiles: Profile[]; errors: AgentConfigError[] };
}
