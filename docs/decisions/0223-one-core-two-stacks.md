# 0223. One core, two stacks

- Status: proposed
- Date: 2027-01-02
- Will supersede, as its epics land: parts of [0002](0002-sqlite-durable-queue.md), [0005](0005-local-only.md), [0014](0014-atomic-turn-commit.md), [0036](0036-lease-renewal-deferred.md) and [0099](0099-one-server-per-database.md) (table below)

## Context

Today the server is one process with one SQLite file and one writer (ADR 0002), on loopback only (ADR 0005). We want to run it in containers, with several workers, on a core that names no product. The largest obstacle is that 66 places open a transaction whose work must be synchronous ([unit-of-work.ts](../../src/core/shared/unit-of-work.ts)).

The input is the [brief](../plan/infrastructure/brief.md). The [epic plans](../plan/infrastructure/README.md) say how it is built. Nothing is built yet. Statements about outside products were read in their docs, not tried.

## Decision

The core calls ports, and one file per stack picks the adapters. Two complete stacks pass the same tests: an open one (Postgres, NATS, Garage files, Docker) and an AWS one (DynamoDB, SQS, S3), built and tested only against local emulators: ExtendDB, ElasticMQ and Garage.

### Decided by the human

- Both stacks are supported, and both run locally in Docker so they can be tested properly.
- Changing a component means choosing another adapter, with no change in the core.
- A task keeps one container for its whole life, across its turns. A container per turn was rejected, since the agent would lose its context.
- The repo's root folder stays clean: new files go in a folder of their own, and files at the root today move where their tool allows it.
- The work is split into epics, each with its own plan.
- **Decision 6**, on 2027-01-02: `agents/`, `teams/`, `workflows/`, `shared/`, `rules/`, `config/`, `templates/`, `evals/` and `user/` go under one folder, after the workflow graphs cutover (W7). This is part of the work (epic E12), not an extra. The folder's name is only a proposal: `agentbus/`, the same layout as a plugin's `.agentbus/`, with `definitions/` as the alternative.
- **Decision 12**, on 2027-01-02: the AWS stack uses **DynamoDB**. No later point asks this again, and completing that stack (E9) is firm. Rejected: the Postgres adapter on RDS.
- **Never real AWS**, on 2027-01-02. See the next section.

### Never real AWS

Decided by the human on 2027-01-02.

- **E10, the run on a real AWS test account, is dropped.** The other epics keep their numbers. Reason: no one will run any of this on AWS.
- The AWS stack is built and tested only against local emulators: ExtendDB, ElasticMQ and Garage.
- No epic, slice, test or script contacts an AWS endpoint, needs an AWS account or uses real credentials. Public AWS documentation may be read.
- Every AWS SDK client gets an explicit endpoint and dummy credentials from our own config, never from `~/.aws`, from `AWS_*` environment variables or from a metadata service. With no endpoint set, or with an `amazonaws.com` host, the adapter refuses to start. E4 builds this guard, with its contract test, before the first AWS adapter.
- The ECS adapter and the AWS login and secrets adapters cannot be tested without AWS, so they are not planned. Task containers use Docker on both stacks.
- What the emulators cannot show (`TransactionConflict`, throttling, the delay of an index, the real limits) is covered by injected errors and by checks in our own adapter.

**Behaviour on real AWS stays unproven.** Passing on the emulators does not show that the AWS stack works there.

### Proposed. Accepting this ADR decides them

The human has not decided anything in this part. An outside session accepted these recommendations so that the plans could be written.

**From the brief**, with the corrections of "Where the brief does not hold":

- API processes serve people and the page. Worker processes, one per machine, claim work, supervise containers, run the gate and handle due timers. There is no separate scheduler service. Agents have no database access: they ask their worker.
- One valid owner at a time, not a step that runs exactly once. Every claim has a `claim_no` that grows, every write of a worker carries it, and an old number is refused. The steps are `claimTask`, `renewLease`, `addTurnRecords`, `finishTurn` and `releaseTask`. The port has three more calls, since some writes today happen outside a turn's end: `startTurn` (the task starts working before the turn runs), `chargeRun` (a run that did not finish is charged, even when its claim was lost) and `endRun` (the watchdog and the rules for a failed run change tasks after the claim is gone).
- The queue, the tasks and the messages come from one database, as one bundle of adapters.
- A port is a whole step, asynchronous, designed for the weaker product. It never lends out an open transaction. A turn's end is decided in three moves: load what is needed with the version of each thing, run today's task rules over an in-memory draft, and write the draft's changes in one call. If a version moved, load and decide again.
- Wake-ups are hints. They may be lost, late or repeated. A regular check finds what they missed.
- A task that waits for subtasks, a person or a timer holds no running container. Subtasks come before new requests, so a tree cannot block itself.
- Files have three uses, each with its own lifetime: snapshots of a working folder, long results, and the archive.
- The API checks who may see a task and fans out live events over SSE. The event channel knows nothing of users.

The brief's ninth point, on talking, is not decided here. Team and workflow channels are separate work, asked for by the human on 2027-01-02, with its own design.

**Decision 1. A lease is on an agent and a thread** (the agent alone when it is `static`).

- Reason: it keeps today's behaviour. There are threads without a task, agents on one thread can run at once, and a `static` agent runs one turn across all its threads.
- Budget and container belong to the task, found from the thread. All turns of a task run on the worker that holds its container.
- Rejected: a lease on the whole thread (agents that run side by side today would take turns); leases on tasks only, with a task made for every other thread (more change for the same result); a container per agent and thread (it breaks "one container per task").

**Decision 2. Audit rows and steps are saved before the turn ends, and count only once it lands.**

- **This changes ADR 0014.** Audit rows and steps are no longer written in the turn's transaction. They are written before it, and count only once the turn is stored.
- It is narrower than it reads. The audit rows of the gate's hook and MCP decisions are already written at once today. Only the rows and steps of `native` and `code` runs wait for the end, and only those move.
- Reason: nothing bounds how many a turn records, and DynamoDB bounds a transaction. The port then means the same on every stack.
- Rejected: doing it only on DynamoDB (one port with two meanings); not doing it (the turn does not fit on DynamoDB).

**Decision 3. Cancelling a tree ends the task at once, and those below it within seconds.**

- The store refuses a claim or a finish below a task that ended badly (`canceled` or `failed`). That is any task above, not only the parent. `completed` does not count, since open subtasks of a completed task run on today.
- Reason: a tree can need more writes than one DynamoDB transaction takes.
- Rejected: ending the whole tree in one write, which DynamoDB cannot do.

**Decision 4. A turn makes at most 20 messages, task changes and questions together.** The tool call above the limit is refused, so the agent reads why.

- Reason: nothing limits this today, and 20 keeps the worst case under the 100 items of a DynamoDB transaction, since a turn creates at most 4 tasks (the limit of open tasks), each 5 items. The number is checked against the baseline of E2.
- Rejected: another number before the baseline says so; no limit.

**Decision 5. Only the turn cycle (10 places) becomes ports before E5.** The other places follow in E5.

- Reason: the thin slice (E4) then tries the turn cycle on both stacks early, and what it teaches changes the ports before the other 56 places are converted. Its report is an engineering check, not a question for the human: where the ports do not fit both databases, they are changed in E3 or E4 before E5 starts.
- Rejected: converting all 66 first.

### Open

| # | Question | Recommended | Blocks |
|---|---|---|---|
| 7 | A task that resumes on another machine. The rest is closed: task containers are Docker on both stacks | A new container from a snapshot, with the same folder and session. Rejected: run a task only on the machine that started it | E8 (several machines) |
| 8 | Whether SQLite stays at the end | Decide after E6, leaning to keep it as the smallest stack, since `pnpm check` must not need Docker | No epic: only the removal of SQLite |
| 9 | The data now in SQLite | Start empty; the old file stays readable. An import tool only if the history is wanted on the new stack | E6 |
| 10 | Login and users | Their own ADR before anyone else uses the server. Until then the startup token | No epic of this plan |
| 11 | Who pays for Claude when others use the server | Each user brings their own key; decided with login | No epic of this plan |

Decision 12 is closed: see "Decided by the human".

## Where the brief does not hold

1. **"A worker claims a task, not a message."** Some threads have no task (the page, `pnpm cli send`, schedules), one thread can hold messages for several agents that may run at once, and a `static` agent runs one turn across all its threads. The lease is on the agent and thread (decision 1).
2. **"A port says: finish this turn."** True of the port, but not enough alone. The task rules read and write in turn inside today's transaction. It takes the draft and the versions described above.
3. **`finishTurn` as one transaction.** Nothing limits what one turn does today. A chain is at most 3 tasks, so about 20 may be open below one, and ending them with their events, messages and waits can still pass 100 items. It fits only with decisions 2 to 4.
4. **Four steps.** There are four more calls: `addTurnRecords`, `startTurn`, `chargeRun` and `endRun`.
5. **"About 53 places."** There are 66.
6. **"All four assume one process."** There are more: schedules and other timers, turn tokens and running turns held in memory, CLI commands that open the database, the self-update by restart, and worktrees and session files on this disk.
7. **One container for a task's whole life, and none while it waits.** On Docker both hold on one machine: stop it and start it again. Another machine has no copy. There it comes back from a snapshot, as a new container with the same folder and session (decision 7). The brief also speaks only of tasks: a thread without a task gets a container of its own, which stops after the turn.
8. **A clean root.** The files are easy to move. The folders are not: an agent's `workspace: .` means the folder that holds `agents/`, so the repo root and the definitions root must become two settings first (decision 6, E12).
9. **A server in a container** cannot be reached through a published port while it listens on loopback. It uses host networking until E7.
10. **A run on a real AWS account.** Not done: see "Never real AWS". The table column "On real AWS" of the brief's first version and its fourth kind of test do not apply.

## Rejected

- Postgres on RDS for the AWS stack, instead of DynamoDB (decision 12).

- MinIO (its community edition is archived), LocalStack (needs an account token), DynamoDB Local (AWS now points new local work to ExtendDB).
- Kafka as the work queue: at most an event history, later.
- A container per turn, and a separate scheduler service.
- Lending an open asynchronous transaction to the core. DynamoDB has none: a transaction is one request.
- The task rules in each adapter: two or three copies of the same rules, and the standards forbid a repository that decides.
- One port method for each of the 66 places.

## What it supersedes, and when

The older ADRs stay in force until the epic named here lands.

| ADR | Part superseded | When |
|---|---|---|
| 0002 | "Messages live in a SQLite table": becomes one of several adapters | E6 |
| 0002 | "Unfinished claims are redelivered on restart": replaced by expired leases | E7 |
| 0002 | "Single writer": replaced by one valid owner per lease | E7 |
| 0005 | "Listens on `127.0.0.1` only" and the `Host` check | E7 |
| 0005 | "No login screen" | The login ADR, not this one |
| 0014 | Audit rows written in the turn's transaction (decision 2); the steps with them | E3 |
| 0036 | All of it | E3 |
| 0099 | One server per database, on the Postgres and DynamoDB stacks. SQLite keeps its lock | E7 |

What stays of 0002: a message is written before the sender gets its ok, it is `done` only once the turn is saved, delivery is at least once and idempotent by message id. What stays of 0005: the startup token, the `Origin` check and no open CORS.

## Later ADRs, named only

- Messages between tasks, as far as the channels do not cover them.
- Team and workflow channels, owned by the separate work. This plan only carries them to both stacks (E11).
- Login and users.
- Who pays for Claude when others use the server.

## Consequences

- The core stops assuming that nothing changes between a read and a write. A write can be refused as stale and is decided again.
- Until its own cancellation arrives, a running turn below a cancelled task may go on spending and acting outside the store (files, a push).
- Two turns at once on one task each get what is left of its budget, so a task can pass it. This is so today and is accepted.
- A second agent on a task waits for the worker that holds its container, even if another worker is free.
- There are two more stacks to keep green. Tests that need Docker get their own command, and `pnpm check` never needs it.
- SQLite keeps working on `main` throughout.
- Behaviour on real AWS stays unproven.
- Work on the engine and the store starts after W7.
