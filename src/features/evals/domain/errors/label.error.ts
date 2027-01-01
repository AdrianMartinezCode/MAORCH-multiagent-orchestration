/** A label that cannot be written; `field` names the input that is wrong. */
export class LabelError extends Error {
  constructor(
    readonly field: "task_id" | "rubric" | "verdict",
    message: string,
  ) {
    super(message);
  }
}
