import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ChangeLabellingSettingsCommand } from "../../commands/change-labelling-settings/change-labelling-settings.command.ts";
import type { LabellingSettings } from "../../domain/model/label-job.ts";

/** Changes the fields given and answers the settings now. */
export interface ChangeLabellingSettingsPort
  extends UseCase<ChangeLabellingSettingsCommand, LabellingSettings> {}
