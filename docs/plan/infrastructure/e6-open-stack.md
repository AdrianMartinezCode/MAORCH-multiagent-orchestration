# E6: Open stack

Part of [one core, two stacks](README.md) ([ADR 0223](../../decisions/0223-one-core-two-stacks.md)). Needs [E4](e4-thin-slice.md) and [E5](e5-other-ports.md). Decisions 8 and 9 are read before it starts.

From the brief: task data, wake-ups, files and live events on the open stack (the table); one file per stack (goal); the fifth step of the proposed order; the whole-system test.

## Goal

The server runs with all its data in Postgres, its events on NATS and its files in Garage, chosen by one file per stack. A batch of scripted tasks ends with the same tasks, results and events on SQLite and on the open stack.

## Existing data starts empty

**Proposed, and still open (decision 9).** The open stack starts with an empty database. The SQLite file is not touched and stays readable with the SQLite stack. There is no import tool, unless the human wants the old history on the new stack; it would then be one more slice.

What is not there on the new stack, and should be read before deciding: tasks and their history, sessions to resume, approvals and grants, external callers and their tokens, subscriptions, ratings and evals, proposed note changes, and saved workflow shapes. What lives on disk as definitions is not affected.

## What is out

- The AWS stack (E9).
- The split into API and workers (E7): one server process, as today.
- Containers per task and snapshots of working folders (E8).
- Channels (E11).
- Removing SQLite. It keeps working, and whether it stays is decision 8, taken after this epic.

## Ports and files

No new task-data port: E3 and E5 made them. What is typed to SQLite today:

| Today | Change |
|---|---|
| `src/main/repositories.ts`: the bundle is `Pick<SqliteDatabase, ...>` | An explicit type of ports, which both stacks build |
| `src/main/cli-context.ts` creates `new SqliteDatabase` | It builds the stack that the setting names |
| `src/features/adapter-types.ts`: `Migration.up` and `stores` take a `better-sqlite3` database | A second slot per feature for Postgres |
| `src/core/message/ports/out/message.queue.ts` and `Transactional`, implemented by `sqlite-database.ts` | Checked after E5: what is left of them must be ports |
| `src/main/run.ts`: a file lock on the database, then `recover()` | Postgres: a lock held in the database until E7, and no `recover()`, since a dead process's leases expire |

New:

| File or folder | What |
|---|---|
| `src/main/stack-sqlite.ts`, `stack-open.ts` | The one file per stack. The setting is read in `src/adapters/in/cli/arguments.ts` |
| `src/adapters/out/postgres/` (E4 started it) | Schema, migrations, one repository or reader per SQLite one |
| `src/features/{evals,feedback,memory,workflows}/adapters/out/postgres/` | The feature stores |
| `src/adapters/out/nats/nats-event-bus.ts` | `EventPublisher` and `EventSubscriber` (`src/core/shared/`), beside today's `src/adapters/out/memory/event-bus.ts` |
| `src/core/shared/file.repository.ts` (proposed name) | Put, get, delete a file by key, with a use: long result, snapshot, archive |
| `src/adapters/out/s3/`, and a local-folder adapter for SQLite | Garage through the S3 client, built by the [endpoint guard](e4-thin-slice.md#the-endpoint-guard) |

**Live events** may be lost, late or repeated, and have no number today. Proposed: they stay hints. Task events are read from the store by their number, as `stream-task.route.ts` does now, and the page loads its lists again when it reconnects.

**Files.** Each use has its own lifetime. This epic uses the first only: a text above 32 KB is stored as a file and the row holds its key. Snapshots are E8.

## Slices

No two slices that run together share a file.

| | What | Files | After |
|---|---|---|---|
| 6a | The bundle as ports, and the choice of stack; no change of behaviour | `src/main/repositories.ts`, `stack-sqlite.ts`, `cli-context.ts`, `run.ts`, `arguments.ts` | E5 |
| 6b | Postgres schema and migrations, the feature slot | New schema and runner in `src/adapters/out/postgres/`, `src/features/adapter-types.ts`, `adapter-registry.ts` | 6a |
| 6c | Contract cases for the repositories that have none, on SQLite first | `test/support/` | 6a, beside 6b |
| 6d | Tasks, threads, messages | Their Postgres files and `test/stacks/` | 6b, 6c |
| 6e | Turns, sessions, audit, gate traces and settings | same | 6b, 6c, beside 6d |
| 6f | Approvals, questions, schedules, external callers, subscriptions | same | 6b, 6c, beside 6d |
| 6g | Readers: decisions, metrics, audit log, tables of the page | same | 6d, 6e |
| 6h | Feature stores: evals | `src/features/evals/` | 6d, 6e |
| 6i | Feature stores: feedback, memory | `src/features/feedback/`, `memory/` | 6d, beside 6h |
| 6j | Feature stores: workflows | `src/features/workflows/` | 6d, beside 6h and 6i |
| 6k | NATS events | `nats-event-bus.ts`, its stack test | 6a, beside any |
| 6l | Files port, S3 and folder adapters, long texts | The new port and adapters, the writers of long texts, `package.json` | 4b, 6a |
| 6m | The open stack wired: lock, no recover, its settings | `src/main/stack-open.ts`, `run.ts`, `package.json`, `infra/README.md`, `CLAUDE.md` | 6d to 6l |
| 6n | Whole-system batch on both stacks | `test/stacks/whole-system.stack.ts` | 6m |

6l and 6m both change `package.json`: one after the other.

## Tests

- Every contract case of every port runs on SQLite in `pnpm test` and on Postgres in `pnpm test:stacks`.
- Two claims, two posts and two finishes at once on Postgres, many times: no lost update, and a deadlock is tried again.
- A schema step applied to a database of the previous version keeps its rows.
- Events: a subscriber that was away reads the task's events from its last number and misses none; a repeated event does no harm.
- Files: put and get; a missing key; the guard's cases for the S3 client.
- Whole system: one batch with the scripted `scripts/demo-claude.mjs`, on SQLite and on the open stack, with the same tasks, results and events.
- Given an old SQLite file, when the open stack starts, then the file is unchanged.

## Done

- `pnpm check` passes with no Docker, and `pnpm test:stacks` passes.
- `serve` with the open stack runs the batch, and `pnpm test:e2e` passes.
- No file outside `src/main/` and the adapters knows which stack runs.
- `infra/README.md` says how to start the open stack, and that it starts empty.

## Risks

- Two SQL dialects: each query with joins or JSON must be read, not translated by eye. Order that SQLite gives by chance is not given by Postgres.
- `BEGIN IMMEDIATE` lets one writer at a time today. Postgres does not: a rule that relied on it shows only here. The race tests are the check.
- Every later schema change is now written twice. The contract tests catch a missed one only where a case reads the column.
- Page queries that read the store often (the task stream polls) cost a round trip each.
- `test/layers.test.ts` must accept the new folders.

## What earlier epics must answer

- E3: the names of the ports of the draft, and how often `stale` comes up.
- E4: the Postgres client library, how migrations run, the lock order, and the round trips per step. Many round trips per load mean batch reads before 6d.
- E5: that every port of the database answers with a `Promise`, features included.

## Open questions

- Decision 8: whether SQLite stays.
- Decision 9: start empty (proposed above).
- Whether CLI commands that open the database work on the open stack here, or wait for E7.
- Whether Postgres starts from one full schema or repeats every SQLite step. Proposed: one full schema, then shared numbers.
