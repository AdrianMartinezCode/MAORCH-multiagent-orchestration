import type {
  LabelJob,
  LabellingSettings,
} from "../../domain/model/label-job.ts";

export interface LabelJobRepository {
  settings(): LabellingSettings;
  /** Changes the fields given and returns the settings now. */
  setSettings(patch: Partial<LabellingSettings>): LabellingSettings;
  /** Every labelling attempt, oldest first. */
  list(): LabelJob[];
  /** Throws when the task, rubric, version and attempt already have a job. */
  insert(job: LabelJob): void;
  update(
    id: string,
    patch: Partial<
      Pick<
        LabelJob,
        | "state"
        | "verdict"
        | "rationale"
        | "evidence"
        | "error"
        | "model"
        | "endedAt"
      >
    >,
  ): void;
  /** The job whose labelling task is `labelTaskId`, or null. */
  byTask(labelTaskId: string): LabelJob | null;
  /**
   * What the labelling tasks made since then count against the daily cap: their
   * cost, and at least the budget of one that failed or was canceled.
   */
  spend(sinceIso: string): number;
}
