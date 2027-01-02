# Brief: one core, two stacks

Where this brief differs from [ADR 0223](../../decisions/0223-one-core-two-stacks.md) or the epic plans, they replace it.

What the human decided about running MAORCH in containers and scaling it, and what is still open. This is the input of the ADR and the epic plans. The picture is [alternatives.html](../../research/infrastructure/alternatives.html). Where they differ, this file wins.

Nothing here is built. Statements about outside products were read in their docs or in articles, not tried.

## Goal

The core does not know which products it runs on. It calls ports, and one file per stack picks the adapters. Two complete stacks exist and pass the same tests:

| Part | Open stack | AWS stack, emulated locally | On real AWS |
|---|---|---|---|
| Task data, queue, channels | Postgres | ExtendDB (`extenddb/extenddb-dev`) | DynamoDB, same adapter |
| Wake-ups | NATS | ElasticMQ (`softwaremill/elasticmq-native`) | SQS, same adapter |
| Files | Garage | Garage | S3, same adapter |
| Live events | NATS | NATS | NATS in a container |
| Task containers | Docker | Docker | ECS adapter, tested only there |
| Login, secrets | Local | Local | AWS adapters, tested only there |

Not chosen: MinIO (its community edition is archived), LocalStack (needs an account token), DynamoDB Local (AWS now points new local work to ExtendDB), Kafka as the work queue (at most an event history, later).

## Decided by the human

1. Both stacks are supported, and both run locally in Docker so they can be tested properly.
2. Changing a component means choosing another adapter, with no change in the core.
3. A task keeps one container for its whole life, across its turns. A container per turn was rejected, since the agent would lose its context.
4. The repo's root folder stays clean: the new files go in a folder of their own, and files that are at the root today move where their tool allows it.
5. The work is split into epics, each with its own plan.

## Proposed with the human, no objection so far

1. **Processes.** API × N serves people and the page. Worker × N, one per machine, claims tasks, supervises their containers, runs the gate and handles due timers. There is no separate scheduler service. Agents have no database access: they ask their worker.
2. **Claims.** A worker claims a task, not a message. Each task has its own lease and a `claim_no` that grows with every claim. Every write of a worker carries it, and an old number is refused. The four steps are `claimTask`, `renewLease`, `finishTurn` and `releaseTask`. The promise is one valid owner at a time, not that a step runs exactly once.
3. **Saved together.** The queue, the tasks and the messages come from the same database, as one bundle of adapters. They are never split over two products.
4. **Ports are whole steps.** A port says "finish this turn", and never lends out an open transaction. It is designed for the weaker product, and is asynchronous.
5. **Wake-ups are hints.** They may be lost, late or repeated. A regular check finds what they missed.
6. **Waiting frees the slot.** A task that waits for subtasks, a person or a timer holds no running container. Subtasks come before new requests, so a tree cannot block itself.
7. **Files have three uses:** snapshots of a task's working folder, long results, and the archive. They are separate jobs with their own lifetimes.
8. **Live events.** The API checks who may see a task and fans out over SSE. The event channel knows nothing of users.
9. **Talking.** Task messages stay within one task tree. A team or workflow run has one shared channel: members read it on their next turn, and only a mention wakes one. A reader of tainted text becomes tainted.

## Known obstacles

- `UnitOfWork` is synchronous, and the standard in [patterns.md](../../standards/patterns.md) requires it. About 53 places used it when this was counted. This is the largest piece of work.
- Task trees, scorecards and totals use SQL joins. DynamoDB needs read copies for them, kept up to date as tasks change.
- DynamoDB limits the size of an item and the number of items in one transaction. Check the current limits and hold `finishTurn` against them.
- Real DynamoDB can cancel one of two transactions on the same item (`TransactionConflict`). ExtendDB normally makes the second wait, so the tests must inject the error.
- Startup recovery returns every claimed message to the queue, the live events are in memory, the server lock uses a pid, and agents reach the server at `127.0.0.1`. All four assume one process on one machine.
- Claude's login in a container (`CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token`) is untested here. It is for the human's own use only. `claudeEnv` drops most other `CLAUDE*` variables.

## Order proposed

1. Root folder, containers and a measured baseline for today's server.
2. Ports as whole steps with contract tests, passed first by today's SQLite.
3. One thin slice on both stacks: claim, renew, finish and release, with wake-ups.
4. **Stop.** The human decides from the slice whether DynamoDB is worth completing. The other choice is the Postgres adapter on RDS.
5. The open stack complete, then the worker split from the API, then a container per task.
6. The AWS stack complete, then a run on a real test account.
7. Task messages and channels, written once against the ports.

Today's SQLite stack keeps working on `main` throughout. Whether it stays for good is open.

Another session is building the workflow graphs ([plan](../workflow-graphs/README.md)). Work on the engine and the store starts after its cutover (W7). Migration numbers after 32 are not reserved for anyone.

## Tests

1. **Contract:** the same cases against every adapter of a port.
2. **Whole system:** one batch of tasks with scripted agents on both stacks, with the same tasks, results and events at the end.
3. **Failure:** kill a worker, freeze it past its lease, lose and repeat wake-ups.
4. **Real AWS:** the contract cases, plus ECS, permissions and throttling, on a small test account.

Local `pnpm check` must not need Docker. The tests that do have their own command.

## Open

- Whether SQLite stays as a third, smallest stack or only as the way there.
- How existing data moves from SQLite.
- Login and users: there is no user entity today. This needs its own ADR.
- How Claude is paid for when others use the server.
