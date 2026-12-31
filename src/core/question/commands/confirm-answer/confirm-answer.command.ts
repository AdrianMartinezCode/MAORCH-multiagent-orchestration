export class ConfirmAnswerCommand {
  constructor(
    readonly id: string,
    /** When the proposal the human saw was made. */
    readonly proposedAt: string,
    /** `trusted` is the human's setting confirming it in code (ADR 0146). */
    readonly how: "confirmed" | "trusted" = "confirmed",
  ) {}
}
