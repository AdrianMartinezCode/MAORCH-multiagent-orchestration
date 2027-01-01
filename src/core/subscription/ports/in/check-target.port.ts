import type { UseCase } from "../../../shared/use-case.ts";
import type { CheckTargetQuery } from "../../queries/check-target/check-target.query.ts";

/** The normalized target; throws when the caller may not follow it. */
export interface CheckTargetPort extends UseCase<CheckTargetQuery, string> {}
