# 0171. Cheaper eval reads

- Status: accepted
- Date: 2026-12-21

## Context

`GET /api/evals/scorecards` froze the server. On the live database (2 GB, 56k audit rows, 35 targets) a profile of the route took 2.6 to 14.6 s, all of it on the event loop: the facts SQL of every target, the calibration rebuilt per target, and one sync `git log` per target. The page's nav ("N to label") also fetched the label queue (`/api/evals/labels/queue?limit=500`) on every page load and every view change.

Where the time went, measured on a copy of the database:

- The `denials` subquery of the facts SQL (`evals/adapters/sqlite.ts`) joins `audit a ON a.message_id = m.id AND a.agent = mt.agent AND a.decision = 'deny'`. `audit` had no index on `message_id`, so SQLite built an automatic index over all audit rows on each of the 35 executions. The facts took 1839 ms; with an index on `audit(message_id)` they took 460 ms, and the whole view went from 2172 to 855 ms.
- `scorecardFor` rebuilt `calibrationLookup(calibrationRows(...))` for each target although it does not depend on the target: 48 to 238 ms.
- `GitVersions` ran `execFileSync` per target inside the request.

## Decision

Tier T2: it copies patterns already in the repo and adds no layer.

1. **Index** `audit_message` on `audit (message_id)`, in `SCHEMA` after the audit table (next to `gate_traces_audit` and `messages_thread`). `openDatabase` runs `SCHEMA` on every open, so an existing database gets it at its next start (26 ms on the 2 GB copy); no `user_version` bump, since it is a core table index and not a feature migration. `message_id` alone: the `agent` and `decision` terms cut too little to pay for a wider index. `SCORECARD_FACTS_SQL` is exported so a test reads its query plan.
2. **Calibration once per view.** `calibrationOf(store)` holds the old body (undefined when the store has no `labels` or `judgedItems`); `scorecardFor` takes `opts.calibrated` and falls back to `calibrationOf`; `scorecardsView` computes it once. `sampledGrades` stays per target.
3. **Git off the event loop, in the HTTP route only.** `gitVersionsFor(dirs, since)` runs the same `git -C dir log --format=… [--since=…] -- .` per unique folder with async `execFile` and `Promise.all`, and answers `VersionSource.commits` from the results (keyed by folder and `since`); a key it was not asked for falls back to `GitVersions`. `GitVersions` and `gitVersionsFor` share `gitArgs` and `parseLog`, and a git failure gives `[]` in both, so the output is the same by construction. The route needs the folders before the view runs, so `scorecardTargets(input, query)` is extracted from `scorecardsView` (bucket check, targets, `not_found`, same order) and the handler is `async`.
4. **Nav count from a light endpoint.** `GET /api/evals/labels/count` answers `{ "total": n }` from `labelCount`, which shares a private `unlabelled(store)` with the queue (the human-label filter) and makes no `taskRating` call. The page fetches it on load, on the refresh signal and after a label is sent, not when the view changes. The nav was capped at 500 and now shows the true number. The queue endpoint, `labelQueueView`, `LabelQueue.tsx` and the label POST are unchanged.

## Rejected

- **A cache of `scorecardsView`.** Eleven tables feed it, written by core and by several features, and `since=28d` moves with the clock; a missed invalidation shows a wrong scorecard.
- **A worker thread (or a second connection).** After the index and the calibration change, the sync part is about 530 ms; a worker needs its own DB handle and the feature wiring (`wireFeatures`, definitions) copied across, for a stall the human accepted (Q1).
- **One `git log` per repo.** The per-target `git log -- .` calls keep their arguments, so the history of a folder stays what git says for that folder.
- **A composite index** `(message_id, agent, decision)`, and other indexes: no gain over `message_id` at today's row counts.
- **Async everywhere.** `FeatureTool.execute` is sync, so the agent tool (`eval_read` op `scorecard`) and the CLI stay sync; they gain the index and the calibration change but still run git inline.

## Consequences

- The scorecards page answers in about a fifth of the time and no longer holds the loop for git. The facts SQL and `sampledGrades` still run on the loop in the route (about half a second here), and so does the agent path.
- `Promise.all` starts up to one git process per target at once. No spike showed in the run below (the request took 765 ms against 530 ms on the loop, so git was about 235 ms off it); the cap is 8 if a repo grows to where it does.
- Each audit insert writes one more B-tree entry; negligible at the gate's insert rate.
- Output is identical: the scorecards body had the same length before and after (116364 bytes) and tests compare the view with the old per-target result.

## Before and after

One machine, a read-only backup of `data/agents.db` per variant, an in-process Hono app with `evalsRoutes`, the real agents and teams, one cold request then five warm ones. Before is the base commit (5fece34), after is this change.

| | Before | After |
|---|---|---|
| `GET /api/evals/scorecards?since=28d`, cold | 3090 ms | 955 ms |
| same, warm median / max | 3506 / 3644 ms | 765 / 906 ms |
| event-loop stall during it, median / max | 3504 / 3636 ms | 530 / 663 ms |
| `GET /api/evals/labels/queue?limit=500` | 2 ms (3 cold), 24 KB, 0 stall | 2 ms (4 cold), 0 to 1 ms stall |
| `GET /api/evals/labels/count` | 404 | 2 ms median, 5 max |
| `SqliteStore` open (adds the index once) | 21 ms | 69 ms |

The queue was cheap here (about 50 judged items), so the count endpoint saves a request body and a per-task rating lookup rather than seconds; the nav count no longer depends on queue size and no longer reloads on a view change.

**Disk load.** Before: `loadavg` 2.43 2.12 1.67 (6 CPUs), `vmstat 1 5` showed wa 0 to 1% (bi 0 to 1708, bo 0 to 4) with the first line averaging wa 2%. After: `loadavg` 2.17 2.09 1.67, wa 0%, bi 0 to 1140, bo up to 656. Both below the CPU count; the stress probe of task t_0eb88149 was not running (`pgrep -fa stress` empty). The 2 GB file sits in the page cache (the first open after the copy took 3.4 s, a discarded run). An earlier before run, made before the stall recorder waited a tick, gave the same wall times (median 3640 ms, max 4090 ms).
