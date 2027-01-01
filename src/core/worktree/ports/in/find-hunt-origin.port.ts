import type { UseCase } from "../../../shared/use-case.ts";
import type { HuntOriginOf } from "../../domain/model/worktree-hold.ts";
import type { FindHuntOriginQuery } from "../../queries/find-hunt-origin/find-hunt-origin.query.ts";

/**
 * Why an item's commits may be a bug hunt's. An origin this database does not
 * know may be one.
 */
export interface FindHuntOriginPort
  extends UseCase<FindHuntOriginQuery, HuntOriginOf> {}
