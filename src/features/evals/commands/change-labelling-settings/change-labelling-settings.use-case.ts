// The switch of automatic labelling and its limits (L2).
import type { LabellingSettings } from "../../domain/model/label-job.ts";
import type { ChangeLabellingSettingsPort } from "../../ports/in/change-labelling-settings.port.ts";
import type { LabelJobRepository } from "../../ports/out/label-job.repository.ts";
import type { ChangeLabellingSettingsCommand } from "./change-labelling-settings.command.ts";

export class ChangeLabellingSettingsUseCase
  implements ChangeLabellingSettingsPort
{
  constructor(
    private readonly labelJobs: Pick<LabelJobRepository, "setSettings">,
  ) {}

  execute({ patch }: ChangeLabellingSettingsCommand): LabellingSettings {
    return this.labelJobs.setSettings(patch);
  }
}
