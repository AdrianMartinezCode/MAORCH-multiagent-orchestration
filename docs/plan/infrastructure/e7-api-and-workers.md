# E7: API and workers

Part of [one core, two stacks](README.md) ([ADR 0223](../../decisions/0223-one-core-two-stacks.md)). Needs [E6](e6-open-stack.md).

## Goal

On one machine, API processes serve people and the page, and worker processes claim work, run the turns and their gate, and handle due timers. A worker that dies or freezes loses its work to another one, and nothing is stored twice.

## What is out

- Several machines and a container per task ([E8](e8-task-containers.md)). Worktrees and session files stay on this disk.
- A separate scheduler service.
- Login and users (their own ADR). Until then, the startup token.
- Several processes on SQLite: it keeps one process and its lock.

## Files and ports likely touched

The one-process assumptions, and where they live:

| Assumption | Where |
|---|---|
| Every claim goes back to the queue at start; one server by pid | `src/main/run.ts`, `src/adapters/out/system/server-lock.ts` |
| Claiming is a poll of this process; the same poll fires schedules | `src/core/engine/dispatcher.process.ts`, `src/main/stack-dispatcher.ts` |
| Timers: watchdog, sweep, labelling, signal check, plugin watch, `advance-run` | `src/core/engine/watchdog.process.ts`, `src/main/stack-background.ts` |
| Turn tokens, running turns and live agents in memory | `open-turn.registry.ts`, `running-turn.registry.ts`, `live-agent.registry.ts` in `src/core/engine/` |
| Agents call `127.0.0.1` | `src/adapters/out/claude/args.ts`, `sdk-options.ts`, `src/adapters/out/antigravity/` |
| Loopback only, and the `Host` check ([ADR 0005](../../decisions/0005-local-only.md)) | `src/adapters/in/http/start.ts`, `auth.ts` |
| Update by pulling and restarting itself | `src/adapters/out/system/self-update.ts`: stays for the one-process stack only |
| CLI commands open the database themselves | `src/main/cli-context.ts`, [architecture.md](../../architecture.md): they go through the API, or stay SQLite only |

Wake-ups use the ports of [E4](e4-thin-slice.md), and live events the NATS adapter of E6. A due timer is claimed like work, or belongs to one worker. Agents get no database access: they ask their worker. [E9](e9-aws-stack.md#running-beside-e7-and-e8) says how this epic and that one share files.

## What earlier epics must answer first

- E3 and E4: the lease time, how often it is renewed, and the margin.
- E4: how a worker is told to stop a run whose task was cancelled.
- E6: whether live events stay hints, and what CLI commands do on the open stack.

## Done

- Two workers and an API process run the batch of E6 with the same tasks, results and events.
- With injected failures, no turn is stored twice and no work is lost: a worker killed, a worker frozen past its lease, wake-ups lost and repeated.
- Each timer fires once with two workers.
- SQLite runs as one process, as before. `pnpm check` needs no Docker.

## Risks

- A listener beyond loopback with only the startup token. What is allowed must be decided before it is opened.
- After a takeover, the new owner may read the session totals before the lost run is charged, and count that cost twice. Check it here.
- State held in memory that the list above misses.

## Open questions

- Which timers are claimed, and which belong to one worker.
- How a cancel or a live view from the API reaches the worker that runs the turn.
- The address agents call, as a setting, which E8 then uses from a container.
