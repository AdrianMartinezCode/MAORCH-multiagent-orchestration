import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ReactionSettings } from "../../domain/model/feedback-values.ts";
import type { GetReactionSettingsQuery } from "../../queries/get-reaction-settings/get-reaction-settings.query.ts";

export interface GetReactionSettingsPort
  extends UseCase<
    GetReactionSettingsQuery,
    { settings: ReactionSettings; usedToday: number }
  > {}
