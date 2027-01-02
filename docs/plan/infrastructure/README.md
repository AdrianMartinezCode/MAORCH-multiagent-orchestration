# Plan: one core, two stacks

Decision: [ADR 0225](../../decisions/0225-one-core-two-stacks.md) (proposed). What the human decided first: [brief.md](brief.md). The picture: [alternatives.html](../../research/infrastructure/alternatives.html). Where the brief differs from the ADR or an epic plan, they win; the ADR lists [where the brief does not hold](../../decisions/0225-one-core-two-stacks.md#where-the-brief-does-not-hold).

E1 and slices 2a to 2d of E2 are built; the measurements (2e) are pending. Accepting the ADR decides its decisions 1 to 5. Each epic has its own file in this folder, named below.

## Requirements for every epic

1. **SQLite keeps working on `main`** after each merge, so any epic can be merged alone.
2. **The code standards win** ([docs/standards](../../standards/README.md)). If one does not fit, stop and ask. A standard an epic changes is changed in the open, in that epic.
3. **No test is weakened, skipped or deleted** to get green.
4. **`pnpm check` never needs Docker.** The tests that do have their own command.
5. **The core names no product.** Changing one means choosing another adapter.
6. **Migration numbers are taken at merge.** None after 32 is reserved.
7. **No personal data and no private names.** The repo is public.
8. **Work on the engine and the store starts after W7**, the cutover of the [workflow graphs](../workflow-graphs/README.md).
9. **Never real AWS** (decided by the human on 2027-01-02, see the [ADR](../../decisions/0225-one-core-two-stacks.md#never-real-aws)). No epic, slice, test or script contacts an AWS endpoint, needs an AWS account or uses real credentials. The AWS stack runs only against ExtendDB, ElasticMQ and Garage.
10. **Every AWS SDK client is built through the guard** of [E4](e4-thin-slice.md#the-endpoint-guard): an explicit endpoint and dummy credentials from our own config, never from `~/.aws`, `AWS_*` variables or a metadata service. With no endpoint, or an `amazonaws.com` host, the adapter refuses to start. This includes the S3 client used with Garage.

## How an epic runs

The orchestrator is the outside Claude session that runs this plan. It works on `claude/infrastructure-e<N>`, writes the brief of each slice, and does not write the code.

1. Slice the epic into tasks of a few short turns, with no file shared between slices that run together.
2. `builder` tasks with exact test files to run, never the whole suite.
3. The orchestrator checks each slice from the code, not from the report, then merges it.
4. `reviewer` and `verifier`, which did not build it, check the epic. Findings go back to a builder.
5. The orchestrator runs the full `pnpm check`, and `pnpm test:e2e` when the page or a route changed.
6. PR, merge to `main`, next epic.

## Epics

"Core" says whether the epic touches the engine or the store.

| # | Epic and file | Contents | Needs | State | Core | Can start before W7 | Runs beside |
|---|---|---|---|---|---|---|---|
| E1 | Clean root, [`e1-clean-root.md`](e1-clean-root.md) | Three files leave the root; `infra/` is the place for new ones | | Built | No | Yes | W7 |
| E2 | Containers and baseline, [`e2-containers-baseline.md`](e2-containers-baseline.md) | Compose files, an image of today's server, the local products, a measured baseline, Claude's login in a container | E1 | 2a to 2d built; 2e (measurements) pending | No | Yes | W7 |
| E3 | Turn steps as ports, [`e3-turn-steps.md`](e3-turn-steps.md) | The port for claim, renew, records, finish and release, its contract tests, SQLite first, the engine on it | W7; E2 (slice 3d) | Waits for W7 | Yes | No | E4, once slice 3a is merged |
| E4 | Thin slice, [`e4-thin-slice.md`](e4-thin-slice.md) | The same port on Postgres with NATS and on ExtendDB with ElasticMQ, with injected failures; the guard against real AWS; not wired to `serve` | E2, slice 3a | Waits | No (new adapters only) | No | The rest of E3 |
| E5 | The other ports, [`e5-other-ports.md`](e5-other-ports.md) | The remaining transactions become asynchronous ports; `UnitOfWork` goes | E3, E4 | Not started | Yes | No | |
| E6 | Open stack, [`e6-open-stack.md`](e6-open-stack.md) | Postgres for all data, NATS events, Garage files, one file per stack | E4, E5 | Not started | Yes (store) | No | |
| E7 | API and workers, [`e7-api-and-workers.md`](e7-api-and-workers.md) | Several processes on one machine; the one-process assumptions go | E6 | Not started | Yes | No | E9 |
| E8 | Container per task, [`e8-task-containers.md`](e8-task-containers.md) | Docker adapter, snapshots, a waiting task frees its slot, several machines | E7 | Not started | Yes | No | E9 |
| E9 | AWS stack, [`e9-aws-stack.md`](e9-aws-stack.md) | DynamoDB for all data, read copies, ElasticMQ; emulators only | E5, E6 | Not started | Yes (store) | No | E7, E8 |
| E10 | Dropped | Was a run on a real AWS test account. The human decided never to go to real AWS; the other numbers stay | | Dropped | | | |
| E11 | Channels on both stacks, [`e11-channels-on-both-stacks.md`](e11-channels-on-both-stacks.md) | The storage port and adapters for the channels that the separate work has built by then | E6, E9, the channels work | Waits for the channels work | Yes (store) | No | |
| E12 | Definitions folder, [`e12-definitions-folder.md`](e12-definitions-folder.md) | `agents/`, `teams/` and the like under one folder (decision 6) | E1, W7 | Waits for W7 | No (path code only) | No | Nothing: runs alone |

E1 and E2 did not wait for W7. Both edit `package.json` and `CLAUDE.md`, so E2 follows E1. W7 edits `CLAUDE.md` and the README too: whoever merges second rebases those lines. No other epic depends on E12. It moves files all over the repo, so nothing runs beside it: its plan names [the window](e12-definitions-folder.md#slices). E9 runs beside E7 and E8 only where they [share no file](e9-aws-stack.md#running-beside-e7-and-e8).

## The check after the thin slice

E4 writes a report, for each stack: lines of code and hours of work per adapter, the contract cases each passes, round trips and time of each step, what had to be taken out of one transaction for DynamoDB alone, and the list of read copies E9 needs.

It is an engineering check, and nobody waits for the human. Where the ports do not fit both databases, they are changed in E3 or E4 before E5 starts.

## Channels

Team and workflow channels are separate work, asked for by the human on 2027-01-02. It starts after the workflow graphs and has its own design: mentions of an agent, a task or everyone, subthreads, and a count of pending messages. This plan neither designs nor builds channels; E11 only carries them to both stacks.

The two efforts meet in the store and the turn cycle, which are E3 and E5 here. **They agree on the order before either starts there.** If channels come first, E3 counts the transactions again and the limit per turn includes channel posts. If E3 comes first, channels are written on its port.

## Open decisions

Decisions 1 to 5 are proposed in the ADR and are decided when it is accepted; they block E3, and decision 3 also E5. Decision 6 is decided: the definition folders move. Decision 12 is decided too: the AWS stack uses DynamoDB. Of decision 7, containers are Docker on both stacks. The rest is open.

| # | Question | Recommended | Blocks |
|---|---|---|---|
| 6 | The name of the folder for the definitions (a proposal only) | `agentbus/`, like a plugin's `.agentbus/`; or `definitions/` | E12 |
| 7 | A task that resumes on another machine | A new container from a snapshot, with the same folder and session | E8 (several machines) |
| 8 | Whether SQLite stays at the end | Decide after E6, leaning to keep it | No epic: only the removal of SQLite |
| 9 | The data now in SQLite | Start empty; the old file stays readable | E6 |
| 10 | Login and users | Their own ADR before anyone else uses the server | No epic here |
| 11 | Who pays for Claude when others use the server | Each user brings their own key | No epic here |

## Coverage of the brief

| In the brief | Epic |
|---|---|
| Table: task data and queue | E3, E4, E5, E6, E9 |
| Table: channels | The separate work, then E11 |
| Table: wake-ups, files, live events | E4; E6 and E8; E6 |
| Table: task containers | E8 (Docker on both stacks; no ECS) |
| Table: login, secrets | E7 keeps the startup token; no AWS adapter |
| Decided 1 and 2: two stacks, swappable parts | E2, E4, E6, E9 |
| Decided 3: one container per task | E8 |
| Decided 4: clean root | E1, E2, E12 |
| Decided 5: epics | This file |
| Proposed 1: processes | E7 |
| Proposed 2: claims | E3, E4 |
| Proposed 3: saved together | E6, E9 |
| Proposed 4: whole steps as ports | E3, E5 |
| Proposed 5: wake-ups are hints | E4, E7 |
| Proposed 6: waiting frees the slot | E8 |
| Proposed 7: files | E6, E8 |
| Proposed 8: live events | E6, E7 |
| Proposed 9: talking | The separate work, then E11 |
| Obstacle: synchronous `UnitOfWork` | E3, E5 |
| Obstacle: SQL joins | E9 |
| Obstacle: transaction limits, transaction conflicts | E3 and E4; E4 |
| Obstacle: one process; Claude's login | E7; E2 |
| Order proposed 1 to 4 | E1 and E2; E3; E4; its report |
| Order proposed 5 to 7 | E6, E7, E8; E9; E11 |
| Tests: contract, whole system, failure, real AWS | E3 and E4; E6 and E9; E4 and E7; not done (E10 dropped) |
| Open: SQLite and its data | E6 (decisions 8, 9) |
| Open: login, payment | Their own ADR (decisions 10, 11) |

## The root folder

Every entry at the root today. Nothing new goes there.

| Entry | Stays or moves |
|---|---|
| `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` | Stay: pnpm |
| `tsconfig.json` | Stays: editors and `tsc` look here, and `web/tsconfig.json` names it |
| `biome.json` | Stays: Biome and editors look here |
| `vitest.config.ts` | Stays: Vitest's default, named in `tsconfig.json` and run by that name in the agents' texts |
| `vitest.e2e.config.ts` | Moves to `test/e2e/vitest.config.ts`; the `test:e2e` script changes (E1) |
| `.git`, `.gitignore` | Stay: git |
| `.claude/`, `CLAUDE.md`, `.mcp.json` | Stay: Claude Code |
| `README.md`, `LICENSE` | Stay: GitHub |
| `CONTRIBUTING.md` | Moves to `.github/` (a new folder), which GitHub also reads (E1) |
| `.env.example` | Moves to `config/env.example` (E1), and with `config/` again in E12 |
| `.env` (ignored) | Stays: read from the working directory (not checked) |
| `src/`, `test/`, `web/`, `scripts/`, `docs/` | Stay: the code and its texts, named in `tsconfig.json`, `vitest.config.ts` and `package.json` |
| `plugin/` | Stays: the Claude Code plugin that other machines install by this path, and `skill:zip` uses it |
| `agents/`, `teams/`, `shared/`, `rules/`, `config/`, `templates/`, `evals/`, `user/` | Move under one folder (E12). No tool forces their place, only our code |
| `workflows/` | W7 removes the eight workflow folders; whatever is left under this name moves with the others (E12) |
| `data/`, `dist/`, `node_modules/` (ignored) | Stay: this machine's state, the build, pnpm |
| New compose files, Dockerfiles and emulator settings | `infra/` (new, E2) |

What E12 changes: an agent's `workspace: .` means the folder that holds `agents/`, so the repo root and the definitions root become two settings before anything moves. The paths also change in `src/adapters/in/cli/arguments.ts`, `src/main/deps.ts`, `src/main/stack-core.ts`, `src/main/stack-services.ts`, the paths checked by `src/features/evals/domain/model/case-changes.ts`, `tsconfig.json`, `.gitignore`, `CLAUDE.md` and the agents' texts. Project plugins keep their format.
