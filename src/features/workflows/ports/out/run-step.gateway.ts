// How the use cases of a run's steps read the world and write a plan.
import type { EngineView } from "../../domain/model/engine-plan.ts";
import type { HandOut } from "../../domain/model/engine-settle.ts";
import type { Announce } from "./node-task.gateway.ts";

export interface RunStepGateway {
  /** Runs `work` in one transaction, and announces what it wrote after it. */
  transact<T>(work: (announcements: Announce[]) => T): T;
  /** What there is of an open run. */
  read(runId: string): EngineView | undefined;
  /** Inside `transact`: writes the plan made from `view`. */
  write(view: EngineView, plan: HandOut, announcements: Announce[]): void;
}
