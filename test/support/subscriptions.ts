// What tests ask of the subscription's use cases, over one store.

import type { EntityDeps } from "../../src/core/engine/entity-use-cases.ts";
import type { Caller } from "../../src/core/shared/caller.ts";
import type { Clock } from "../../src/core/shared/clock.ts";
import { ClaimSubscriptionsCommand } from "../../src/core/subscription/commands/claim-subscriptions/claim-subscriptions.command.ts";
import { DeliverNoticesCommand } from "../../src/core/subscription/commands/deliver-notices/deliver-notices.command.ts";
import { SubscribeCommand } from "../../src/core/subscription/commands/subscribe/subscribe.command.ts";
import { WaitForNoticesCommand } from "../../src/core/subscription/commands/wait-for-notices/wait-for-notices.command.ts";
import type {
  Claim,
  Subscriber,
  SubscriptionLevel,
} from "../../src/core/subscription/domain/model/subscription.ts";
import { CheckTargetQuery } from "../../src/core/subscription/queries/check-target/check-target.query.ts";
import { CheckTargetUseCase } from "../../src/core/subscription/queries/check-target/check-target.use-case.ts";
import { FindPendingNoticesQuery } from "../../src/core/subscription/queries/find-pending-notices/find-pending-notices.query.ts";
import { ListSubscriptionsQuery } from "../../src/core/subscription/queries/list-subscriptions/list-subscriptions.query.ts";
import type { Repositories } from "../../src/main/repositories.ts";
import { taskReadsModule } from "../../src/main/task-lifecycle.module.ts";
import { subscriptionsApi } from "./tasks.ts";

/** Neither following unchecked nor looking at notices asks about an agent. */
const noAgents = { execute: () => false };

/** Follows the target without asking whether the caller may read it. */
export const subscribe = (
  store: Repositories,
  who: Subscriber,
  target: string,
  level?: SubscriptionLevel,
) =>
  subscriptionsApi(store, noAgents).subscribe.execute(
    new SubscribeCommand(who, target, level, true),
  );

export const pendingNotices = (store: Repositories, who: Subscriber) =>
  subscriptionsApi(store, noAgents).findPendingNotices.execute(
    new FindPendingNoticesQuery(who),
  );

export const deliverNotices = (store: Repositories, who: Subscriber) =>
  subscriptionsApi(store, noAgents).deliverNotices.execute(
    new DeliverNoticesCommand(who),
  );

export const waitingNow = (store: Repositories, who: Subscriber) =>
  subscriptionsApi(store, noAgents).list.execute(
    new ListSubscriptionsQuery(who),
  ).waiting;

export const waitNotices = (
  store: Repositories,
  who: Subscriber,
  opts: { waitSeconds: number; pollMs?: number; clock: Clock },
) =>
  subscriptionsApi(store, noAgents, opts.clock).waitForNotices.execute(
    new WaitForNoticesCommand(who, opts.waitSeconds, opts.pollMs),
  );

export const parseTarget = (
  store: Repositories,
  { agents }: Pick<EntityDeps, "agents">,
  caller: Caller,
  raw: string,
) =>
  new CheckTargetUseCase(
    taskReadsModule(store.tasks).findTaskChain,
    agents.exists,
  ).execute(new CheckTargetQuery(caller, raw));

export const claimSubscriptions = (
  store: Repositories,
  { agents }: Pick<EntityDeps, "agents">,
  who: Subscriber,
  claim: Claim,
) =>
  subscriptionsApi(store, agents.exists).claim.execute(
    new ClaimSubscriptionsCommand(who, claim),
  );
