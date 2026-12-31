import type { UseCase } from "../../../shared/use-case.ts";
import type { Subscription } from "../../domain/model/subscription.ts";
import type { ListSubscriptionsQuery } from "../../queries/list-subscriptions/list-subscriptions.query.ts";

/** What the session follows, and what in it waits on the session now. */
export interface ListSubscriptionsPort
  extends UseCase<
    ListSubscriptionsQuery,
    { subscriptions: Subscription[]; waiting: string[] }
  > {}
