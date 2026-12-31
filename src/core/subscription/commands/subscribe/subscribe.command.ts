import type {
  Subscriber,
  SubscriptionLevel,
} from "../../domain/model/subscription.ts";

export class SubscribeCommand {
  constructor(
    readonly who: Subscriber,
    /** As given; it is stored normalized. */
    readonly target: string,
    readonly level: SubscriptionLevel = "actionable",
    /**
     * Follows without asking whether the caller may read the target. For an
     * investigation that `human` asked for and an outside caller is told it
     * follows; delivery still tells a session only of its own task trees.
     */
    readonly unchecked: boolean = false,
  ) {}
}
