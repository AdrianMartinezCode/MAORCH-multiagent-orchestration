import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ChangeReactionSettingsCommand } from "../../commands/change-reaction-settings/change-reaction-settings.command.ts";
import type { ReactionSettings } from "../../domain/model/feedback-values.ts";

export interface ChangeReactionSettingsPort
  extends UseCase<ChangeReactionSettingsCommand, ReactionSettings> {}
