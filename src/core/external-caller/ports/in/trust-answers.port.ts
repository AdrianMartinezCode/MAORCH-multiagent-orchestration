import type { UseCase } from "../../../shared/use-case.ts";
import type { TrustAnswersCommand } from "../../commands/trust-answers/trust-answers.command.ts";

/** For the human's CLI only (ADR 0146). Throws ExternalCallerNotFoundError. */
export interface TrustAnswersPort
  extends UseCase<TrustAnswersCommand, void> {}
