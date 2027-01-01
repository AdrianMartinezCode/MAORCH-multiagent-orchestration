// Stores the reaction settings with the given keys changed (ADR 0172).

import {
  parseReactionSettings,
  type ReactionSettings,
} from "../../domain/model/feedback-values.ts";
import type { ChangeReactionSettingsPort } from "../../ports/in/change-reaction-settings.port.ts";
import type { ReactionSettingsRepository } from "../../ports/out/reaction-settings.repository.ts";
import type { ChangeReactionSettingsCommand } from "./change-reaction-settings.command.ts";

export class ChangeReactionSettingsUseCase
  implements ChangeReactionSettingsPort
{
  constructor(private readonly settings: ReactionSettingsRepository) {}

  execute({ change }: ChangeReactionSettingsCommand): ReactionSettings {
    const next = parseReactionSettings({ ...this.settings.get(), ...change });
    this.settings.put(next);
    return next;
  }
}
