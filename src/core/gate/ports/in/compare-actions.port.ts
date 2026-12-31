import type { UseCase } from "../../../shared/use-case.ts";
import type { Matrix } from "../../domain/model/explanation.ts";
import type { CompareActionsQuery } from "../../queries/compare-actions/compare-actions.query.ts";

/** Every action for every agent, side by side. */
export interface CompareActionsPort
  extends UseCase<CompareActionsQuery, Matrix> {}
