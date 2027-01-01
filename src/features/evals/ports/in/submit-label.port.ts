import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { SubmitLabelCommand } from "../../commands/submit-label/submit-label.command.ts";

/**
 * Writes the labeller's answer and ends its job; `recorded` is false for a
 * trial. Throws what `check-label-answer` throws.
 */
export interface SubmitLabelPort
  extends UseCase<SubmitLabelCommand, { recorded: boolean }> {}
