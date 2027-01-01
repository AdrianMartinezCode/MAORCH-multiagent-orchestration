// Whether reactions are read and how much (ADR 0172), kept in the `settings` table.

import type { ReactionSettings } from "../../domain/model/feedback-values.ts";

export interface ReactionSettingsRepository {
  /** The stored value, or the default (off) when there is none or it cannot be read. */
  get(): ReactionSettings;
  /** Throws on a value out of range. */
  put(settings: ReactionSettings): void;
}

declare module "../../../../ports/store/store.ts" {
  interface FeatureRepositories {
    readonly reactionSettings: ReactionSettingsRepository;
  }
}
