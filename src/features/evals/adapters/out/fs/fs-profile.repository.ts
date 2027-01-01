import type { Profile } from "../../../domain/model/profile.ts";
import type { ProfileRepository } from "../../../ports/out/profile.repository.ts";
import { loadProfiles } from "./profiles.ts";

export class FsProfileRepository implements ProfileRepository {
  constructor(private readonly agentsDir: string) {}

  all(): Profile[] {
    return this.load().profiles;
  }

  load() {
    return loadProfiles(this.agentsDir);
  }
}
