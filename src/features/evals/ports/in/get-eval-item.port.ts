import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { EvalItem } from "../../domain/model/judge.ts";
import type { GetEvalItemQuery } from "../../queries/get-eval-item/get-eval-item.query.ts";

/** The item untrimmed. Throws EvalItemRefusedError. */
export interface GetEvalItemPort extends UseCase<GetEvalItemQuery, EvalItem> {}
