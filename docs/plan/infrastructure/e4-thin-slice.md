# E4: Thin slice

Part of [one core, two stacks](README.md) ([ADR 0225](../../decisions/0225-one-core-two-stacks.md)). Needs [E2](e2-containers-baseline.md) and slice 3a of [E3](e3-turn-steps.md). Runs beside the rest of E3.

From the brief: task data and the queue, and wake-ups, on both stacks (the table); both stacks swappable (decided 1, 2); claims (proposed 2); wake-ups are hints (proposed 5); transaction limits and conflicts (obstacles); steps 3 and 4 of the proposed order; the contract and failure tests.

## Goal

The contract cases of `WorkQueue` pass on Postgres and on ExtendDB, and a wake-up reaches a waiting worker on NATS and on ElasticMQ. A report then checks, from real numbers, that the port fits both databases.

## What is out

- `serve`, the page, every other table and repository.
- Loading a draft from these stores: the cases build `TurnChanges` themselves.
- `max_concurrent_tasks` on DynamoDB, which needs a counter. It goes in the report as work for E9.
- Files (Garage), live events, containers.
- Real AWS ([ADR](../../decisions/0225-one-core-two-stacks.md#never-real-aws)). The DynamoDB and SQS adapters talk only to ExtendDB and ElasticMQ.

## Ports and files

The port is `src/core/engine/work.queue.ts` with `src/core/engine/turn-changes.ts`, made in slice 3a (read [E3](e3-turn-steps.md) for its calls and rules). Two new out ports, like `src/core/shared/event.publisher.ts`:

```ts
// src/core/shared/wake-up.publisher.ts (new)
export interface WakeUpPublisher { wake(): Promise<void> }
// src/core/shared/wake-up.subscriber.ts (new)
export interface WakeUpSubscriber { onWake(listener: () => void): Promise<() => Promise<void>> }
```

A wake-up carries no data and may be lost, late or repeated. A regular check finds what it missed.

New adapters, each in its own folder, named by technology and port: `PostgresWorkQueue` (`src/adapters/out/postgres/postgres-work.queue.ts`), `DynamodbWorkQueue` (`src/adapters/out/dynamodb/`), `NatsWakeUpPublisher` and its subscriber (`src/adapters/out/nats/`), the SQS pair (`src/adapters/out/sqs/`).

## Slices

| | Files | After |
|---|---|---|
| 4a Dependencies, test command, wake-up ports | `package.json` (one client per product: Postgres, DynamoDB, SQS, NATS; script `test:stacks`), `pnpm-lock.yaml`, `CLAUDE.md`; new `test/stacks/vitest.config.ts`, `src/core/shared/wake-up.publisher.ts`, `wake-up.subscriber.ts`, `test/support/wake-up-cases.ts` | 3a, E2 |
| 4b Endpoint guard, **before any AWS adapter** | New `src/adapters/out/aws/aws-client-config.ts`, `test/support/aws-client-cases.ts`, `test/aws-client-config.contract.test.ts` | 4a |
| 4c Postgres | New `src/adapters/out/postgres/`, `test/stacks/postgres-work-queue.stack.ts` | 4a, beside 4b |
| 4d DynamoDB | New `src/adapters/out/dynamodb/`, `test/stacks/dynamodb-work-queue.stack.ts`, `test/dynamodb-errors.test.ts` (stubbed client, part of `pnpm test`) | 4b, beside 4c |
| 4e NATS | New `src/adapters/out/nats/`, `test/stacks/nats-wake-up.stack.ts` | 4a, beside the other adapters |
| 4f SQS | New `src/adapters/out/sqs/`, `test/stacks/sqs-wake-up.stack.ts`, `test/sqs-client.test.ts` (part of `pnpm test`) | 4b, beside the other adapters |
| 4g Report | New `docs/plan/infrastructure/slice-report.md` | All |

`*.stack.ts` is not matched by the `include` of `vitest.config.ts`, so `pnpm check` never needs Docker. `pnpm test:stacks` needs the products of E2 running. The `builder` agent cannot run `docker`, so the outside session does the Docker runs: it starts the services and runs these tests.

Check the current package names and the product docs before coding: nothing here was tried.

## The endpoint guard

No test or script of this plan may reach AWS. One function builds the settings of **every** AWS SDK client, and no adapter builds them itself:

- It takes the endpoint, the region and a dummy key and secret from our own config, and passes all of them to the client. Nothing comes from `~/.aws`, from `AWS_*` variables or from a metadata service.
- With no endpoint, or an endpoint that is not a URL, it refuses with a named error, and the adapter does not start.
- A host that is `amazonaws.com` or ends in `.amazonaws.com` is refused the same way. Proposed: also `amazonaws.com.cn` and `api.aws`, which are AWS too.

Its contract test (`test/support/aws-client-cases.ts`) runs against the function in 4b and against the client of each AWS adapter as it is built (4d, 4f, later S3):

1. With no endpoint, or an `amazonaws.com` host, it refuses before any request.
2. With `AWS_ENDPOINT_URL`, `AWS_ACCESS_KEY_ID` and `AWS_PROFILE` set to other values, and a home folder with its own `.aws` files, the built client still uses our endpoint and our credentials.
3. Without our credentials it refuses, and asks no metadata service.

4b also checks that no file outside the AWS adapter folders imports the AWS SDK. Check in the SDK's docs which settings it still reads from `~/.aws` or the environment when they are passed explicitly, and set those too. Check that `test/layers.test.ts` lets the adapter folders import `src/adapters/out/aws/`, and move the file where it does if not.

## Postgres

| Table | Key | Columns that matter |
|---|---|---|
| `work_leases` | `agent, thread` (`*` for a `static` agent) | `claim_no`, `worker_id`, `lease_until`, `message_id`, `serves_thread` |
| `messages` | `id`; `seq` identity | `agent`, `thread`, `status`, `attempts`, `claim_no`, body and links |
| `tasks` | `id` | today's fields, `version`, `cost_usd`, `above`, `children`, `agents`, `ending` |
| `task_events` | `task_id, seq` | `type`, `data` |
| `turns` | `message_id` | `claim_no`, output, metrics |
| `turn_records` | `message_id, claim_no, kind, seq` | `data` |
| `run_charges` | `message_id, claim_no` | `usd` |
| `sessions` | `agent, thread` | totals |
| `waits` | `id` | `kind`, `thread`, `status`, data |

Every step locks in one order: tasks by id, then lease, then message. So the claim reads its candidate without a lock, locks the tasks above, and uses `FOR UPDATE SKIP LOCKED` only at the lease and message step. A reported deadlock is tried again. Expiry is compared with the database's clock.

## DynamoDB

One table, keys `pk` and `sk`.

| Item | `pk` / `sk` | Attributes that matter |
|---|---|---|
| Lease | `WORK#<agent>#<thread>` / `LEASE` | `claim_no`, `worker_id`, `lease_until`, `message_id`, `serves_thread`, `next_seq`; `ready` only while something is queued |
| Message | `WORK#<agent>#<thread>` / `MSG#<seq>` | `status`, `attempts`, `claim_no`, body |
| Task | `TASK#<id>` / `TASK` | `version`, `next_event`, `cost_usd`, state, `above`, `children`, `agents`, `ending` |
| Task event | `TASK#<id>` / `EVENT#<seq>` | `type`, `data` |
| Turn | `TURN#<message_id>` / `TURN` | `claim_no`, output, metrics |
| Turn record | `TURN#<message_id>` / `REC#<claim_no>#<kind>#<seq>` | `data` |
| Run charge | `TURN#<message_id>` / `CHARGE#<claim_no>` | `usd` |
| Session | `SESSION#<agent>#<thread>` / `SESSION` | totals |
| Wait | `WAIT#<id>` / `WAIT` | `kind`, `thread`, `status`, data |

For a `static` agent `<thread>` in the `pk` of its lease and messages is `*` (`WORK#<agent>#*`), and each message keeps its real thread as an attribute.

One sparse index on `ready` finds candidates. It lags and is only a hint: the claim then reads the lease and its messages with a strong read. There is no store-wide order: messages are in order within an instance, and by time between instances. A DynamoDB TTL is never used for a lease: it can take days.

## The condition on each write

| Step | Write | Condition |
|---|---|---|
| Claim | Lease: `claim_no` + 1, worker, expiry, the message and thread it serves | No holder, or expired; and `claim_no` as read |
| | Message: claimed, `attempts` + 1, new `claim_no` | `queued`, or `claimed` under the old `claim_no` |
| | Each task above | State is not `canceled` or `failed` |
| Renew | Lease: expiry | `claim_no` and worker are mine |
| Start | Each task changed, its events | `version` as read; lease `claim_no` is mine; message `claimed` under it |
| Records | Put | None. The key holds the `claim_no`, so a repeat writes the same item |
| Finish | Lease: free it, keep `claim_no` | `claim_no` is mine |
| | Message: done | `claimed` under my `claim_no` |
| | Turn: put | Does not exist |
| | Each task changed | `version` as read, or does not exist for a new one |
| | Each task only read | `version` as read |
| | Each task above | State is not `canceled` or `failed` |
| | Cost of each task above | Exists |
| | Each new message and event | Key does not exist; the receiver's `next_seq` and the task's `next_event` grow in the same write |
| | Each dismissed wait | Still pending |
| Release | Lease: free it. Message: queued or failed, with the error | Both under my `claim_no`. With changes, the conditions of finish too |
| Charge | Run charge: put; cost of the task and each above; session totals | The charge does not exist. No condition on the lease |
| End run | Tasks, events, messages; an orphaned claim if named | `version` as read; the orphan's `claim_no` as read, and it is raised |

- On DynamoDB the clock is the worker's, so a taker waits 10 more seconds past expiry. Expiry never refuses the owner.
- A cancel raises `claim_no` on each lease whose `serves_thread` is the task's thread, which shuts the worker out. On the other leases of that thread's agents it only checks that they still do not serve it, else `stale`. A `static` agent's turn on another thread is not touched.
- A save never writes `cost_usd`: cost is only added.

**Tasks above that ended badly.**

- Postgres: find a candidate without a lock, lock the tasks above with `FOR SHARE`, read their state again, then lock lease and message with `SKIP LOCKED` and check them again. On finish, lock each task it writes with `FOR NO KEY UPDATE` and each it only checks with `FOR SHARE`, then check the state. A plain read is not enough, since a cancel can commit right after it.
- DynamoDB: one `ConditionCheck` per task above in the claim's transaction. A claim is then 4 items (lease, message, 2 tasks above at depth 3). On finish the condition sits on the cost update each task above already gets, or a `ConditionCheck` when there is no cost. An item may appear once in a transaction, so a parent that also gets a notice has both conditions on one update.
- The answer is `lost`, and it wins over `stale`: ask DynamoDB to return the old item when a condition fails (to check) and read its state.

## `finishTurn` against the DynamoDB limits

The limits: 100 items and 4 MB for a transaction, 400 KB for an item.

- A turn today is not bounded: `rules/core/limits.pl` limits hops, turns in a thread, depth and open tasks per caller, not what one turn sends, changes or records.
- A chain is at most 3 tasks, so at most 2 are above a task and about 20 open below it.

What makes it fit:

1. Audit rows, traces and steps go before the transaction, under the `claim_no`. The turn item makes them count. Those of a lost attempt are never read, and a cleanup deletes them.
2. At most 20 messages, task changes and questions per turn. A created task has a new thread, so it is 5 items (task, two events, message, the receiver's lease), and a turn creates at most 4: the limit of open tasks per caller (`max_open_tasks(4)`) counts those created earlier in the turn. Worst case: 4 × 5, plus 16 other changes of about 3 items (event, message, receiver's lease), plus about 10 fixed (lease, message, turn, own task, two events, notice, the tasks above) is about 78. The adapter counts exactly and refuses above 100 with a named error. Dismissed waits, and the leases a cancel raises or checks, count too.
3. A tree ends in steps (E3): the first write ends the named task, the next ones its children.
4. A text above 32 KB is stored as a file and the item holds its key (E6, E9). In the slice the adapter refuses an item over 400 KB with a named error.

Merge the changes per item: a task's state, version and cost are one update.

**ExtendDB does not produce `TransactionConflict`** (it makes the second transaction wait) **and does not enforce 4 MB.** The stubbed client covers the first, and a size check in our adapter the second.

Postgres needs none of this, but the port has one meaning, so points 1 to 3 hold for every adapter.

## Tests

The cases of `test/support/work-queue-cases.ts` (1 to 20 in [E3](e3-turn-steps.md)) run on both adapters. `test/support/wake-up-cases.ts`: a listener gets a wake-up; a closed one does not; two publishes may arrive once or twice.

Injected failures:

| Failure | How | Expected |
|---|---|---|
| `TransactionConflict` on claim, renew, finish | Stubbed client | Tried again with a growing wait, at most 5 times; never reported as `lost` |
| Condition failed on the lease, or on a task | Stub and real | `lost` or `stale`, told apart by the position of the reason |
| A task above ended badly against a moved version | Stub | `lost` wins |
| The answer is lost after the commit | Stub throws after sending | The repeat finds its own turn and answers `written` |
| Stop between records and finish | The test stops calling | Taken over; case 9 |
| Throttling | Stub | Tried again |
| The index on `ready` lags | Stub returns an old or empty result | A later check finds the work; the claim decides on a strong read |
| More than 100 items, 4 MB or 400 KB | Large input | Our named error before sending |
| A wake-up lost, late, twice | Drop, delay, repeat | The regular check finds the work; one claim |
| The connection to Postgres is cut during finish | Close it from the test | All or nothing; the repeat answers correctly |

## The report

`slice-report.md`, for each stack:

- Lines of code and hours of work per adapter.
- Which contract cases pass, and which needed a special rule.
- Round trips and time of claim, renew, finish and release.
- What had to be taken out of one transaction for DynamoDB alone.
- How often claims and finishes of one tree collide on the tasks above.
- The read copies E9 needs (task trees, scorecards, totals), and the counter for `max_concurrent_tasks`.
- **Every place where the port did not fit one of the databases,** and the change made. It is an engineering check, not a question for the human: such a port is changed in E3 or E4 before E5 starts.

## Done

- `pnpm check` passes with no Docker.
- `pnpm test:stacks` passes on both stacks.
- The guard's cases pass for every AWS client.
- The report has the numbers above, and no port is left that does not fit both databases.

## Risks

- ExtendDB hides conflicts and differs from DynamoDB in other ways not yet known. Behaviour on real AWS stays unproven.
- Slice 3f or 3g may change the port after E4 has started. The contract cases say what an adapter must do; rerun them after each change.
- `test/layers.test.ts` should accept the new folders: read it before adding them.
- New dependencies: pin them, and keep them out of `src/core/`.

## Open questions

- Lease times on DynamoDB, and the 10 s margin.
- Whether the 32 KB threshold for files is right: measure real sizes in E2.
