import type { UseCase } from "../../../shared/use-case.ts";
import type { SubscribeCommand } from "../../commands/subscribe/subscribe.command.ts";
import type { Subscription } from "../../domain/model/subscription.ts";

/** Follows a target; a new subscriber starts at the latest task event. */
export interface SubscribePort
  extends UseCase<SubscribeCommand, Subscription> {}
