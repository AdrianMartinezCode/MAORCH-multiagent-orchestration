// The reaction settings with today's reads against the cap (ADR 0172).

import type { Clock } from "../../../../core/shared/clock.ts";
import type { ReactionSettings } from "../../domain/model/feedback-values.ts";
import { utcDay } from "../../domain/model/reaction-candidates.ts";
import type { GetReactionSettingsPort } from "../../ports/in/get-reaction-settings.port.ts";
import type { ReactionReadRepository } from "../../ports/out/reaction-read.repository.ts";
import type { ReactionSettingsRepository } from "../../ports/out/reaction-settings.repository.ts";
import type { GetReactionSettingsQuery } from "./get-reaction-settings.query.ts";

export class GetReactionSettingsUseCase implements GetReactionSettingsPort {
  constructor(
    private readonly settings: Pick<ReactionSettingsRepository, "get">,
    private readonly reads: Pick<ReactionReadRepository, "callsToday">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(_query: GetReactionSettingsQuery): {
    settings: ReactionSettings;
    usedToday: number;
  } {
    return {
      settings: this.settings.get(),
      usedToday: this.reads.callsToday(utcDay(this.clock.now())),
    };
  }
}
