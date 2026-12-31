import type { Subscriber } from "../../../../core/subscription/domain/model/subscription.ts";

/** How a subscriber reads in tool results: `external:desktop#<session>`. */
export const subscriberName = (who: Subscriber) =>
  who.session ? `${who.caller}#${who.session}` : who.caller;
