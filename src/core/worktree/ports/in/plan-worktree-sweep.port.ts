import type { UseCase } from "../../../shared/use-case.ts";
import type { SweepPlan } from "../../domain/model/sweep-plan.ts";
import type { PlanWorktreeSweepQuery } from "../../queries/plan-worktree-sweep/plan-worktree-sweep.query.ts";

export interface PlanWorktreeSweepPort
  extends UseCase<PlanWorktreeSweepQuery, Promise<SweepPlan>> {}
