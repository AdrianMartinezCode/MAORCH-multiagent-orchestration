/** A request the view cannot answer: a target that is not there, or a bad option. */
export class ScorecardsError extends Error {
  constructor(
    readonly code: "not_found" | "bad_request",
    message: string,
  ) {
    super(message);
    this.name = "ScorecardsError";
  }
}
