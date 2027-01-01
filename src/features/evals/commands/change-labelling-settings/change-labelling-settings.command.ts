import type { LabellingSettings } from "../../domain/model/label-job.ts";

export class ChangeLabellingSettingsCommand {
  /** The fields to change, checked by who reads them. */
  constructor(readonly patch: Partial<LabellingSettings>) {}
}
