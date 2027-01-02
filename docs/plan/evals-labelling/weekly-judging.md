# Weekly judging

Status: built ([ADR 0227](../../decisions/0227-evals-weekly-judging.md), [guide](../../guides/evals.md#weekly-judging)), not yet on a running server: see Landing. First built on 2026-12-25 (draft PR 316, branch `agentbus/t_ad926df1-10e5292`), never merged, and ported to the entity-first code. Extends [ADR 0180](../../decisions/0180-evals-automatic-labelling.md) and [ADR 0183](../../decisions/0183-evals-judge-stale.md).

**Problem.** Automatic labelling picks up judged items by itself, but nothing judged finished tasks by itself: `judge-sample` runs only from `pnpm cli evals judge` or `judge_sample`. Once the queue was empty, no new item arrived.

## Wanted

- **What:** for each full ISO week (Monday 00:00 UTC to the next Monday), the server judges that week's sample, the same pick as the sample command (every rated task and up to 5 unrated ones per agent), from tasks created inside the week; then the pairs that were stale when the week ended (ADR 0183).
- **When:** as soon as the server sees that the last full week is not done. Earlier weeks are never caught up.
- **One switch:** only while `eval_labelling.enabled`. No new setting, no general scheduler. Switched off, no new judge task starts and the week stays not done; switched on, it goes on.
- **One at a time:** one item at a time, at most one of the server's turns. No pace between starts.
- **Cap:** $5 a week. A judge task that did not complete is charged its whole budget, as in a sample call. The 40-item limit of one hand-made call does not apply to the week. A week that reaches the cap ends with items not done, and the view says so.
- **Failures:** an `unknown` whose judge task failed or was never made is tried again after the other items, 3 tries in all. An `unknown` the judge answered, or an item that cannot be built, is not retried that week.
- **Restarts:** a restart in the middle loses nothing, judges no finished item again, writes no duplicate row and never runs two loops. A judge task still open on the very same input is waited on, not made again, also when a hand-made sample runs at the same time. An error is logged and tried at the next tick.
- **State:** derived from judge rows and tasks. The one new stored state is a row per finished week (`eval_judge_weeks`).
- `evals judge` and `judge_sample` by hand keep their own $5 and 40-item limits. One change: they too wait on a judge task that is open on the same input.
- **To see it:** `pnpm cli evals labelling` and `GET /api/evals/labelling` have `judging`. Additive only; no page change.

**Cost.** A judge task costs $0.024 to $0.045, about $0.03 on average, so a week of about 150 items costs about $4 to $5 of judging. Labelling those items costs about $0.07 to $0.14 each, under its own daily cap.

## As built

All under `src/features/evals/`.

- **Store.** `eval_judge_weeks` at schema version 34 (`EVALS_MIGRATION_V34`). Ports `judgeWeeks` (`find`, `latest`, `add`) and `judgeTasks` (`spend`, `openTask`, `endedTask`), with their SQLite adapters, both in `EvalsRepository`.
- **Pure logic.** `domain/model/judge-week.ts`: `WEEKLY_REQUESTER`, the $5 cap, the 3 tries, the week's bounds, how far each item is, which is next, and the status. `pickSample` and `periodPicks` take an `until`.
- **Picks.** `queries/list-sample-picks/` is the item gathering of `judge-sample`, moved out so the week uses it too; `queries/list-week-items/` adds how far each pick of a week is.
- **One item.** `commands/judge-item/` waits on a task already open on the same input, and for the week also reads one that ended with no row. The cost of another call's task is not this call's (`heldBy` on the grade).
- **The loop.** `commands/judge-week/`: one call judges at most one item, and a call made while one runs returns at once. The row of another caller's judge task is left to that caller for a minute (`OWN_ROW_MS`), then written by the week. At the cap an open task is still waited on, and no new one starts. While any weekly task is open no new one starts either: every pending item is asked, so the one that holds it waits on it.
- **Server.** `adapters/in/timer/judging.ts`: a tick at start and every 10 seconds, errors logged; started in `onStart`.
- **View.** `queries/get-judging-status/`: the stored row of the last full week; else, with labelling on, the live counts; else the latest stored week. `queries/list-labelling-items` carries it as `judging`, and the CLI prints one line for it.

Tests: `test/core/evals/` (`judge-week`, `judge-item`, `judge-sample`, `get-judging-status`, `list-sample-picks`, `list-week-items`) and `test/features/evals/` (`judge-week`, `judge-week-store`, `judging-timer`, `labelling-cli`, `route-labelling`, `service-wiring`).

## Landing

Feature migrations run when their version is above the file's `user_version`. The skill store's version 33, on an unmerged branch, must land before this one reaches a running database, or it is skipped there. If this branch lands first, one of the two must be renumbered: this one to 33 and the skill store above it.

Never run the judge or the labeller on the live database, and do not restart or update the server for a test: use fakes.
