import type { Subscriber } from "../../domain/model/subscription.ts";

export class CreateFollowedTaskCommand {
  constructor(
    /** The session that asks and then follows the task. */
    readonly who: Subscriber,
    /** An agent id, or `team:<id>`. */
    readonly agent: string,
    readonly input: string,
    readonly workspace?: string,
    /** The budget the session gave for the task, which only lowers it. */
    readonly requestedBudgetUsd?: number,
  ) {}
}
