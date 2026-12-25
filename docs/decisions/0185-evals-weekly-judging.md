# 0185: The server judges each full week by itself while automatic labelling is on

Date: 2026-12-25. Status: accepted. Extends [0180](0180-evals-automatic-labelling.md) and [0183](0183-evals-judge-stale.md). Plan: [weekly judging](../plan/evals-labelling/weekly-judging.md).

## Context

Automatic labelling picks up judged items by itself, but judging only ran from `evals judge` or `judge_sample`. Once the queue was empty, no new item arrived. The owner decided that judging runs every week on its own.

## Decision

- While `eval_labelling.enabled` is on, the server judges the last full ISO week (Monday 00:00 UTC to the next Monday): what `pickSample` takes from the tasks created in it, then the pairs that were stale when the week ended. No new setting, no general scheduler; earlier weeks are never caught up.
- One item at a time, at most one start a minute, because the judge model's rate limit is 8,000 tokens a minute and an item takes about 5,700.
- An `unknown` whose judge task failed (or was never made) is tried again after the other items, 3 tries in all. An `unknown` the judge answered, or an item that cannot be built, is not tried again in that week.
- The $1 cap of a sample call applies to the week, counted from the cost of the judge tasks requested by `evals:judge-weekly` since the week ended.
- The stored state is one row per finished week (`eval_judge_weeks`, schema 28). Which items a week has, their tries, the spend and the time of the last start follow from the judge rows and the tasks. Only that a week is finished cannot be derived: a rating given later would pick more of its tasks.
- A judge task still open on the very same input is waited on, not made again. This is in `judgeItem`, so it holds for a sample by hand too, and it lets a restarted server take up the judge task it left open.

## Consequences

- `GET /api/evals/labelling` and `evals labelling` gain `judging`: the week, its items, done, failed and when the next one starts.
- A week that reaches the cap ends with items not done.
- A sample by hand that waited on the weekly task still writes its own row, as it does for any cached item. Two callers in the same few milliseconds, before the first task is stored, can still make two judge tasks.
- A week of about 150 items leads to about $20 of labelling at $0.13 an item, under the labelling's own daily cap.
