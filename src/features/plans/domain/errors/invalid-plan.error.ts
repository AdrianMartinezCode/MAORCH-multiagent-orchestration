import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A draft that cannot be stored, with every problem it has. */
export class InvalidPlanError extends DomainError {
  override readonly name = "InvalidPlanError";
  readonly kind = "invalid";

  constructor(readonly problems: string[]) {
    super(
      `the plan was not stored:\n${problems.map((p) => `- ${p}`).join("\n")}`,
    );
  }
}
