import type { UseCase } from "../../../shared/use-case.ts";
import type { CheckAnswerTrustQuery } from "../../queries/check-answer-trust/check-answer-trust.query.ts";

/** Whether the human trusts the caller's relayed answers; never cached, so revoking is immediate (ADR 0146). */
export interface CheckAnswerTrustPort
  extends UseCase<CheckAnswerTrustQuery, boolean> {}
