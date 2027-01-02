# Weekly judging

Status: being ported ([ADR 0227](../../decisions/0227-evals-weekly-judging.md)). First built on 2026-12-25 (draft PR 316, branch `agentbus/t_ad926df1-10e5292`), never merged. Read that branch with `git show`; do not merge it. Extends [ADR 0180](../../decisions/0180-evals-automatic-labelling.md) and [ADR 0183](../../decisions/0183-evals-judge-stale.md).

**Problem.** Automatic labelling picks up judged items by itself, but nothing judges finished tasks by itself: `judge-sample` runs only from `pnpm cli evals judge` or `judge_sample`. Once the queue is empty, no new item arrives.

## Wanted

- **What:** for each full ISO week (Monday 00:00 UTC to the next Monday), the server judges that week's sample, the same pick as the sample command (every rated task and up to 5 unrated ones per agent), from tasks created inside the week; then the pairs that were stale when the week ended (ADR 0183).
- **When:** as soon as the server sees that the last full week is not done. Earlier weeks are never caught up.
- **One switch:** only while `eval_labelling.enabled`. No new setting, no general scheduler. Switched off, no new judge task starts and the week stays not done; switched on, it goes on.
- **One at a time:** one item at a time, at most one of the server's turns. No pace between starts.
- **Cap:** $5 a week. A judge task that did not complete is charged its whole budget, as in a sample call. The 40-item limit of one hand-made call does not apply to the week. A week that reaches the cap ends with items not done, and the view says so.
- **Failures:** an `unknown` whose judge task failed or was never made is tried again after the other items, 3 tries in all. An `unknown` the judge answered, or an item that cannot be built, is not retried that week.
- **Restarts:** a restart in the middle loses nothing, judges no finished item again, writes no duplicate row and never runs two loops. A judge task still open on the very same input is waited on, not made again, also when a hand-made sample runs at the same time. An error is logged and tried at the next tick.
- **State:** derived from judge rows and tasks. The one new stored state is a row per finished week (`eval_judge_weeks`).
- `evals judge` and `judge_sample` by hand behave as before, with their own $5 and 40-item limits.
- **To see it:** `pnpm cli evals labelling` and `GET /api/evals/labelling` gain `judging`. Additive only; no page change.

**Cost.** A judge task costs $0.024 to $0.045, about $0.03 on average, so a week of about 150 items costs about $4 to $5 of judging. Labelling those items costs about $0.07 to $0.14 each, under its own daily cap.

## Pieces

### 1. Store and pure logic (done)

- `eval_judge_weeks` at schema version 34 (`EVALS_MIGRATION_V34`). Version 33 is the skill store's, on an unmerged branch: see Landing.
- `domain/model/judge-week.ts`: `WEEKLY_REQUESTER`, `WEEKLY_CAP_USD`, `WEEKLY_TRIES`, `lastFullWeek`, `weekItems`, `countWeek`, `nextWeekItem`, `weekCapReached`, `storedStatus`; the types `Week`, `WeekItem`, `WeekCounts`, `JudgeWeek`, `JudgingStatus`.
- `pickSample` and `periodPicks` take an `until`. `RealJudgeRow` carries `reason` and `createdAt`. `JUDGE_TASK_FAILED` (`domain/model/judge.ts`) starts the reason of a failed or never made judge task.
- Ports `judgeWeeks` (`find`, `latest`, `add`) and `judgeTasks` (`spend`, `openTask`), both in `EvalsRepository`.

### 2. The loop (app layer, with tests; no server wiring)

- `commands/judge-item/judge-item.use-case.ts`: before making a task, `judgeTasks.openTask(JUDGE_TARGET, judgeInput(item))`; when there is one, wait on it instead, with `created: false` and `costUsd: 0` (it is the other call's cost, or already counted from the tasks). A non-completed one stays a `judge task ... <state>` unknown. The new constructor argument is wired in `eval-runs.module.ts`.
- `commands/judge-week/judge-week.command.ts` and `judge-week.use-case.ts`, port `ports/in/judge-week.port.ts`: one call judges at most one item. A call while one is running returns at once (one instance per server, so there is never a second loop).
  1. Stop when labelling is off, or `judgeWeeks.find(week)` of `lastFullWeek(now)` has a row.
  2. The items: `periodPicks(candidates(since), since, profiles, labellers, until)`; stale pairs `stalePicks(judgedPairs(rows created before until, candidates(""), labellers), shas)`; `mergePicks`; then `weekItems(merged, all rows, shas, until)`. Read each rubric once a pass. The profile and labeller reading is in `judge-sample.use-case.ts`: share it, do not copy it.
  3. `{spentUsd, openUsd} = judgeTasks.spend(WEEKLY_REQUESTER, until)`. With no `nextWeekItem`, or `weekCapReached(spentUsd)`: `judgeWeeks.add({week, finishedAt, ...countWeek(items)})`.
  4. An open weekly task is waited on even when `spentUsd + openUsd` is at the cap (a restart must not lose it); a new one is not started then. The judge's `leftUsd` is `WEEKLY_CAP_USD - spentUsd`.
  5. Judge with `requestedBy: WEEKLY_REQUESTER`. Read the rows again after the wait: when a pass or fail of this task and grader is there (a hand-made sample wrote it), add nothing; else add the row as `judge-sample` does (`caseId` "real", no run).
- Tests `test/core/evals/judge-week.test.ts` (the name `test/layers.test.ts` asks of a use case), from `test/features/evals/weekly-judging.test.ts` of the old branch: a new week starts once, the week's bounds, off and on during a run, one at a time, retry and give up after 3, restart in the middle, server down on Monday, a hand-made sample at the same time, stale pairs after the week's items, and the $5 cap with a failed task charged in full. Drop the one-a-minute cases.

### 3. Server and view

- `adapters/in/timer/judging.ts`: `startJudging(judgeWeek, clock)`, a tick now and every 10 seconds, errors logged, like `labelling.ts` next to it; started in `onStart` of `index.ts`.
- `queries/get-judging-status/` and its port: the stored week of `lastFullWeek(now)`; else, with labelling on, the counts of `weekItems` with `finished: false, capped: false`; else `storedStatus(judgeWeeks.latest(), nextAt)`. Put the item gathering of piece 2 where both can use it.
- `judging` on the view of `queries/list-labelling-items`, its line in `adapters/in/cli` (`judged week 2026-12-21: 148 of 150 done, 0 failed; next starts ...`, and `stopped at the $5 cap` when `capped`), and so on `GET /api/evals/labelling`.
- Re-record the goldens that move; a wiring test on the real task service, gate and fake runner.

### 4. Docs

`docs/guides/evals.md` (Judging and Automatic labelling, with the cost above), one sentence in the Evals part of `CLAUDE.md`, ADR 0227 to Accepted with its index line, and the status of this file.

## Landing

Feature migrations run when their version is above the file's `user_version`. The skill store's version 33 must land before this branch reaches a running database, or it is skipped there. If this branch lands first, one of the two must be renumbered: this one to 33 and the skill store above it.

Never run the judge or the labeller on the live database, and do not restart or update the server: use fakes.
