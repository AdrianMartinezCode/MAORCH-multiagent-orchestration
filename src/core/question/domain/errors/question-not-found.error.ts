import { DomainError } from "../../../shared/domain.error.ts";

/** A question that is unknown or, for an outside session, not one it may answer. */
export class QuestionNotFoundError extends DomainError {
  readonly kind = "not_found";

  /** `ofCaller`: the outside session's text, which does not say whether it exists. */
  constructor(id: string, { ofCaller = false } = {}) {
    super(
      ofCaller ? `no pending question ${id} of yours` : `no question ${id}`,
    );
  }
}
