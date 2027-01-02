import type { UseCase } from "../../shared/use-case.ts";
import type { CreateFields } from "../task-tools/create-fields.ts";
import type { CheckTaskCreationQuery } from "./check-task-creation.query.ts";

export type TaskCreationCheck =
  | {
      decision: "allow";
      rule: string;
      reason: string;
      /** What to create: give it an id and apply it as a `create` change. */
      task: CreateFields;
    }
  | {
      decision: "ask" | "deny";
      rule: string;
      reason: string;
      /** A limit that passes by itself: ask again later. Else it stays. */
      passes: boolean;
    };

/** May this agent, in this task, create that one? Refusals are answers. */
export interface CheckTaskCreationPort
  extends UseCase<CheckTaskCreationQuery, Promise<TaskCreationCheck>> {}
