# E5: `message`, `schedule`, `subscription` and `external-caller`

Same method as [E2](e2-task.md) to [E4](e4-agent-plugin.md). No behaviour change. The code standards decide; this file only says what goes where.

## The decisions that shape it

- **A queue takes a message, it does not make one.** `enqueue` gives the id and the time today, in SQL code. `Message.create` does that now, called by one command, `send-message`, that every sender uses: it runs inside the sender's transaction, announces nothing and returns the message. Claiming, attempts and retries stay in the queue: they are one atomic step, and what a queue is for.
- **`Envelope` becomes `Message`.** It is the entity; its name should say so. `StoredMessage` and `ActiveMessage` keep their names.
- **A webhook and a schedule are the two event sources of one config file.** Their rules live together in `core/schedule`; what a webhook does is send a message, so that command is the message's.
- **An outside session's identity is an entity of its own.** `External` (name, grant, trust, token) is used by approvals, questions and subscriptions, so it does not belong to any of them: `core/external-caller`.
- **Following a task you create is one use case.** Today the `create_task` tool creates, then subscribes. An entry point calls one use case, so the subscription does both.
- **Notices read other entities through their queries.** `core/subscription` never sees the task, approval or question repositories.

## `core/message`

| New | From |
| --- | --- |
| `domain/model/message.ts`: `Message`, `NewMessage`, `MessageStatus`, `StoredMessage`, `ActiveMessage`, `Message.create` (id and time passed in) | `domain/message.ts`, `store/queue.ts` |
| `domain/model/thread.ts`: `ThreadSummary`, `ThreadStats`, `ThreadTurnMetrics`, `Thread.idFrom` (`t-…`) | `store/thread.ts`, `newThread` |
| `domain/model/thread-graph.ts`, with `conversationMessages` | `app/queries/graph.ts` |
| `domain/errors/{unknown-recipient,empty-message,thread-not-found}.error.ts` | `UnknownAgentError`, plain errors, route texts |
| `ports/out/message.queue.ts`: `MessageQueue`; `enqueue(message)` stores what it is given | `store/queue.ts` |
| `ports/out/thread.reader.ts`: `ThreadReader` | `store/thread.ts` (`ThreadQueries`) |
| `commands/send-message` (`NewMessage`): `Message` | every `enqueue` call |
| `commands/post-human-message` (`to`, `body`, `thread?`) | `postFromHuman` |
| `commands/post-webhook-message` (`source`, `to`, `body`): announces it | `hooks-route.ts` |
| `queries/list-threads`, `read-thread-messages`, `read-conversation`, `get-thread-graph`, `list-subagent-runs`, `get-thread-metrics` | `threads-route.ts` |

- `queries/count-queued-messages`: per agent, for `GET /api/agents`, which reads the queue itself today.
- The secret of a webhook and the size of its body are checked by the route: that is about HTTP, not about messages.
- `get-thread-graph`, `list-subagent-runs` and `get-thread-metrics` need turns (E7). They move with their pure functions; the step repository they read stays where it is until then.
- The workflow and step of a listed thread come from `RunReader` (E8). The route keeps adding them.

## `core/schedule`

- `domain/model/schedule.ts`: `Schedule`, `Schedule.nextDue`. `domain/model/event-sources.ts`: `Webhook`, `Sources`, `parseSources`, `splitEventName`.
- `ports/out/schedule.repository.ts`: `lastFired`, `setFired`. `SqliteScheduleRepository`.
- `commands/fire-due-schedule` (`schedule`, `now`): `fired`, `skipped` (its agent is unknown) or `not-due`. A firing is one transaction, announced after its commit. The caller goes over the schedules and prints the warnings, so one that fails later does not hide them.

## `core/external-caller`

- `domain/model/external-caller.ts`: `ExternalCaller` (today `External`), `ExternalCaller.create` with the rule for names.
- `domain/errors/`: `InvalidExternalNameError`, `ExternalCallerExistsError`. Texts word for word.
- `ports/out/external-caller.repository.ts`: `add(caller, token)`, `get`, `save`, `list`, `remove`, `byToken`. The adapter keeps only the token's hash, as now. The token comes from `IdGenerator`.
- `commands/{add,remove}-external-caller`, `commands/grant-approvals`, `commands/trust-answers`; `commands/authenticate-external-caller` (`token`): the caller, marked as seen, or null; `queries/{list-external-callers,find-external-caller}`.
- `check-approval-grant` and `check-answer-trust` ask `find-external-caller`.
- **No entry point but the CLI may reach the grant and the trust**: a layer rule, like `outside-answer`.

## `core/subscription`

- `domain/model/subscription.ts`: `Subscriber`, `SubscriberState`, `Subscription`, `SubscriptionLevel`, `Subscription.covers`, target parsing, session ids. `domain/model/notice.ts`: `Notice`, what wakes a session, the lines.
- `ports/out/subscription.repository.ts`; `ports/out/notice-hint.reader.ts`: the features' hints at the end of a task, implemented in `adapters/out/registry/`.
- `commands/{subscribe,unsubscribe,claim-subscriptions,deliver-notices,wait-for-notices}`, `queries/list-subscriptions` (with what waits now).
- `commands/create-followed-task`: `create-task`, then `subscribe` for the session.
- Needs from `core/task`: `queries/read-events-since` (`cursor`, `limit`), `queries/get-latest-cursor`, `queries/find-task-chain` (`id`). Pending approvals and questions come from their lists.
- **Files are not the only thing read often:** `deliver-notices` runs on every agentbus call. Keep how many reads it makes: each task looked up once, nothing read for a session that follows nothing.

## Entry points

- `adapters/in/http/message/`: `POST /api/messages`, the thread routes, `POST /hooks/:name`. `adapters/in/cli/message/`: `send`, `log`.
- `adapters/in/http/subscription/`: the three `/external/*` routes. `adapters/in/mcp/subscription/`: the four notice tools, one file each. `adapters/in/cli/external-caller/`: `external add|list|grant|revoke|trust-answers|remove`.
- One function reads the bearer token and asks `authenticate-external-caller`; four routes do it by hand today.

## Slices

| # | Slice | After |
| --- | --- | --- |
| 0 | Moves, `Envelope` to `Message`, `ThreadQueries` to `ThreadReader`, by script (orchestrator) | E4 |
| 1 | `core/message`: domain, `send-message` and its nine senders, `post-human-message`, `post-webhook-message` | 0 |
| 2 | `core/external-caller`, its CLI commands, the token check of the routes | 0 |
| 3 | `core/schedule` | 1 |
| 4 | `core/subscription` with its use cases; `notices.ts` gone | 2 |
| 5 | Thread queries, and the entry points of messages and threads | 1 |
| 6 | Entry points of subscriptions, and `create_task` as one use case | 4 |

1 and 2 run in parallel, then 3 with 4, then 5 with 6.

## What a reviewer compares by hand

- A message's id is made before its time, and both inside the transaction that stores it; what order messages of one commit get.
- A schedule seen for the first time does not fire; a restart does not fire twice; an unknown agent moves its clock on.
- A webhook with a wrong secret and one that does not exist get the same 401. A webhook's thread is tainted, a schedule's is not.
- A token is shown once, stored as a hash, and every use marks the caller as seen, also when the call then fails.
- A session hears only of its own task trees; each notice once; a new subscriber only what comes next; an ended task is dropped after its last notice.
- `claim-subscriptions` skips what the caller may not follow, without an error.
- Grant and trust are read on every call.
