# E2: Containers and baseline

Part of [one core, two stacks](README.md) ([ADR 0225](../../decisions/0225-one-core-two-stacks.md)). Starts after [E1](e1-clean-root.md). Can start before W7.

From the brief: both stacks run locally in Docker (decided 1, 2), new files in a folder of their own (decided 4), Claude's login in a container (obstacle), and the first step of the proposed order.

## Goal

One command starts each local product, one starts today's server in a container, and the numbers of today's server are written down.

## What is out

- Any change in `src/`.
- Any adapter for the new products (E4).
- A container per task (E8). Publishing the server to a network (E7).

## Files

All new.

| File | What it is |
|---|---|
| `infra/compose.open.yaml` | Postgres, NATS, Garage |
| `infra/compose.aws.yaml` | ExtendDB, ElasticMQ, NATS, Garage |
| `infra/elasticmq.conf`, `infra/garage.toml` | Their settings |
| `infra/compose.server.yaml`, `infra/server.Dockerfile` | Today's server in a container |
| `infra/server.Dockerfile.dockerignore` | Docker reads it beside the Dockerfile, so nothing goes to the root (to check) |
| `infra/README.md` | How to start and stop, and what was tried on which Docker |
| `scripts/infra-baseline.ts`, `test/infra-baseline.test.ts` | The measurements, and a test of their arithmetic |
| `docs/plan/infrastructure/baseline.md` | The numbers |

Changed: `package.json`, `CLAUDE.md`. No port changes.

## Fixed points

- Every port is published on `127.0.0.1` only. ExtendDB has no login.
- [Never real AWS](../../decisions/0225-one-core-two-stacks.md#never-real-aws): no file here reads `~/.aws` or a real credential, mounts it into a container or names an AWS endpoint. An emulator that wants a key gets a dummy one from `infra/`.
- Every image is pinned to a version. Read the product's docs for names and settings; they were not tried.
- The server listens on `127.0.0.1` in code (`src/adapters/in/http/start.ts:18`), so a published port would not reach it. The server's container uses host networking until E7.
- `data/` is a volume.
- The server image has Node 24 or later, the pnpm version of `package.json`, `git` (worktrees), what `better-sqlite3` needs to build, and a pinned Claude Code CLI for the login test.
- Agents whose `workspaces:` name host paths will not find them in the container. The baseline uses the scripted runs only.

## Slices

| | Files | After |
|---|---|---|
| 2a Products | `infra/compose.open.yaml`, `infra/compose.aws.yaml`, `infra/elasticmq.conf`, `infra/garage.toml` | E1 |
| 2b Server image | `infra/compose.server.yaml`, `infra/server.Dockerfile`, `infra/server.Dockerfile.dockerignore` | E1, beside 2a and 2c |
| 2c Baseline script | `scripts/infra-baseline.ts`, `test/infra-baseline.test.ts` | E1, beside 2a and 2b |
| 2d Joining | `package.json` (scripts `infra:open`, `infra:aws`, `infra:down`, `infra:baseline`), `infra/README.md`, `CLAUDE.md` | 2a, 2b, 2c |
| 2e Run it | `docs/plan/infrastructure/baseline.md` | 2d |

The `builder` agent cannot run `docker`. The outside session does the Docker runs: the checks of 2a and 2b, and the measurements of 2e. The login test stays with the human.

## Baseline

Measure on the host and in the container, with `--claude-bin scripts/demo-claude.mjs`, so there is no model cost. `scripts/storage-bench.ts` is prior art for timing the store.

| Number | How |
|---|---|
| Memory and CPU idle, and with 1, 4 and 8 turns at once | `serve --parallel N` |
| Time from message to claim | The live events `message_queued` and `turn_started` |
| Time of a turn's commit | The script times `CommitTurnUseCase` against a temporary database, without changing `src/` |
| The largest real commit | Read only, from the human's real database: messages, task changes, questions, audit rows, steps and bytes of one turn |
| Changes per turn | Same database: per turn, messages sent, task changes and questions together. Report the median, the 99th percentile, the maximum and how many turns are over 20 |

For the last two rows:

- The script takes the database path as `--db`, opens it read only, and has no default path.
- Count a turn's changes from its audit rows (`send_message`, `ask_human`, `create_task`, `update_task`, `reply_task`, `cancel_task`, decision allow), grouped by `message_id`. Read `src/core/engine/tool-call/steps/label-of.ts` for the exact action names.
- Only numbers go in `baseline.md`. No message text, agent names of private projects or paths. The repo is public.

**This checks decision 4.** The proposed limit is 20 changes per turn. If real turns go over it, nobody waits: take a higher limit before slice 3d of [E3](e3-turn-steps.md), and write it in `baseline.md`, decision 4 of the ADR and E3 as proposed, with its reason and the numbers. A turn must still fit in 100 items: the worst case of [E4](e4-thin-slice.md) allows about 27 (4 new tasks, then about 3 items for each other change), so a higher limit also says how real turns fit, with the exact count of the adapter as the guard.

## Login test

Done by the human, once: `claude setup-token`, then one turn in the container with `CLAUDE_CODE_OAUTH_TOKEN`. `claudeEnv` already keeps that variable (`src/adapters/out/claude/args.ts:215`). The token is never in an image, a file of the repo or a log. It is for the human's own use only.

## Tests

- `test/infra-baseline.test.ts`: given samples, then the median, percentile and maximum are right; given a small database with two turns, then changes per turn are counted per message.
- By hand: each compose file starts healthy and stops clean.

## Done

- Each compose file starts healthy and stops clean.
- `pnpm check` passes with no Docker running.
- `baseline.md` holds the numbers, the login test's result, and the versions used.

## Risks

- ExtendDB has no login and must stay on loopback.
- Host networking behaves differently on Docker Desktop: `infra/README.md` says which Docker was tried.
- `better-sqlite3` and the host's `node_modules` must not be copied into the image.

## Open questions

- Whether the limit of 20 holds for real turns (answered by this epic, with no wait for the human).
