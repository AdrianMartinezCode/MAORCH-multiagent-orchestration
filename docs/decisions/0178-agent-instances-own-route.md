# 0178. The agent's instances have their own route, read one listing at a time

- Status: accepted
- Date: 2026-12-24

## Context

`GET /api/agents/:id` listed the agent's instance worktrees and ran two git commands for each one, `git rev-list --count HEAD..<branch>` and `git status --porcelain`, with `execFileSync`. `builder` has 431 to 432 worktrees, so one request spawned about 864 processes and held the event loop for 10.8 to 18.7 s (the `debugger` found it, task t_ee12231f). The open drawer fetches the route again on each message queued, turn finished or thread cancelled (150 ms debounce), so it repeated while agents worked.

**This froze the live server as well as the oversized steps.** The 28 s for `GET /api/agents/builder` and the 41 s for `GET /api/teams` that [ADR 0177](0177-gate-detail-out-of-turn-steps.md) measured live include both causes: the 2.6 GB of step detail and the synchronous git work. ADR 0177 fixes only the first.

## Decision

Tier T2: the change copies the pattern of the turn steps (ADR 0177) and adds no layer.

1. **Agent details runs no git.** `instances` is gone from `GET /api/agents/:id` and from `AgentDetails`. `GET /api/agents/:id/instances` answers the same list, in the same order and shape (`AgentInstance`: an `InstanceInfo` without `path` and `workspace`), 404 for an unknown agent.
2. **One computation at a time.** The route keeps one pending listing per agent; a request that arrives while it runs shares its result. There is no cache by time: once the listing ends, the next request computes again.
3. **`listInstancesAsync`** (from the `debugger`'s `dbcb27a7`, by hand) runs git as child processes and keeps the event loop free. `listInstances` stays for the CLI (`worktrees`, `--prune`); `prunable` and the prune rules are unchanged. Both share `planInstances` and `instanceInfo`.
4. **Fewer processes.** The commits ahead of each branch come from one `git for-each-ref --format='%(refname)%09%(ahead-behind:HEAD)'` per repo, over the branches needed (200 per call), instead of one `rev-list` per worktree. A branch that does not exist is not in the output and gives `ahead: null`, as `rev-list` failing did. If `for-each-ref` fails (git older than 2.41, no HEAD), the per-worktree `rev-list` takes over. `git status` is still one process per worktree.
5. **At most 4 git processes at once**, in a module-wide limit shared by every listing, since the server shares the machine with running agents.
6. **The page asks when the section is looked at.** `Instances` is a closed `<details>` in the Activity tab. It calls `GET /api/agents/:id/instances` when it is opened, and again when the agent's details are fetched while it is open, but never while a load is running (a refresh that arrives meanwhile is dropped). Nothing else in `web/src` read `details.instances`, so no count or badge needed a replacement. The section now always shows, closed, instead of hiding when empty; an empty list says "No instances."

Tests: `test/agent-instances-route.test.ts` (equal to the sync listing for a dirty, an ahead, a missing-branch and a non-worktree folder; details spawn no git, through a `git` shim in `PATH`; two simultaneous requests run one computation; one `for-each-ref` for the needed branches only; at most four at once; the fallback), `test/agent-details-worktrees.test.ts`, `test/task-workspace.test.ts` and `web/test/agent-details.test.tsx`.

## Before and after

`builder` on the real `data/worktrees` (432 worktrees, 21 repos), 2026-12-24, read-only git (`GIT_OPTIONAL_LOCKS=0`, no prune), against a copy of the bench database for the task workspaces, while agents were running. Load average (1, 5, 15 min) 14.7, 15.8, 17.1 at the start and 19.9, 17.1, 17.4 at the end. Two runs each; read them as orders of magnitude. "Lag" is the longest gap of a 5 ms timer, the time the event loop was blocked.

| | Before (sync) | After |
|---|---|---|
| Git processes per request | 864 (432 `rev-list` + 432 `status`) | 454 (22 `for-each-ref` + 432 `status`) |
| Listing time | 34.1 s and 22.4 s | 8.8 s and 6.1 s |
| Event loop lag | 34.2 s and 22.4 s | 0.75 s and 0.33 s |
| `GET /api/agents/builder` | with the listing, 22 to 34 s blocked | 0.69 s, 0 git processes |
| `GET /api/agents/builder/instances`, one request | n/a | 5.0 s, lag 0.28 s |
| Three at once | 3 listings | 4.5 s, 454 processes (one listing), lag 0.24 s |

Both listings were equal in the same run (the JSON of the sync and the async list matched). The sync run is the old route's code (`listInstances`); the debugger measured 10.8 to 18.7 s on the live server at lower load.

## Consequences

- The drawer opens without waiting for git; only a person who opens Instances waits, and the server stays responsive while it runs.
- `git status` is still one process per worktree, so opening Instances for `builder` costs about 430 processes, four at a time. Pruning idle worktrees (`pnpm cli worktrees --prune`) is what shrinks it.
- A refresh that arrives while a load runs is dropped, so a list can be one refresh behind until the next one.
- The module-wide limit of 4 is shared by all agents' listings: two agents opened together take turns.
- Amends [0045](0045-turn-steps-agent-details.md) (the agent details answer no longer carries `instances`) and completes [0177](0177-gate-detail-out-of-turn-steps.md) (the other cause of the slow agent page).
