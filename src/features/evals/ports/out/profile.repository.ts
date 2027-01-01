import type { Profile } from "../../domain/model/profile.ts";

export interface ProfileRepository {
  /** Every eval profile, read fresh on each call. */
  all(): Profile[];
}
