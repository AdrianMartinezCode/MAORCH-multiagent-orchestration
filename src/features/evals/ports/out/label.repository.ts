import type { Label, ResolvedLabel } from "../../domain/model/label.ts";

export interface LabelRepository {
  /** Writes a label; the same task, rubric and labeller replace the earlier one. */
  add(label: Label): void;
  /**
   * The resolved label of each task and rubric (of one rubric when named).
   * Feedback counts for `overall` only, read now and never copied: good is
   * pass, bad is fail, mixed has no label.
   */
  list(rubric?: string): ResolvedLabel[];
}
