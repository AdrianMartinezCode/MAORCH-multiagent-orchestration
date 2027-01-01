import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { IsHeldOutQuery } from "../../queries/is-held-out/is-held-out.query.ts";

/** Whether the task, or one above it, was requested by a run of the holdout suite (ADR 0167). */
export interface IsHeldOutPort extends UseCase<IsHeldOutQuery, boolean> {}
