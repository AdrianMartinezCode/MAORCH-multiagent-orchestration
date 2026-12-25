# Weekly judging

Status: built 2026-12-25 ([ADR 0185](../../decisions/0185-evals-weekly-judging.md)); not yet seen running on the live database. Extends [ADR 0180](../../decisions/0180-evals-automatic-labelling.md) and [ADR 0183](../../decisions/0183-evals-judge-stale.md).

**Problem.** Automatic labelling picks up judged items by itself, but nothing judges finished tasks by itself: `judgeSample` (`src/features/evals/app/sample.ts`) only runs from `pnpm cli evals judge` or `judge_sample`. Once the queue is empty, no new item arrives. The owner has decided that judging runs every week on its own.

## Wanted

- **What:** for each full ISO week (Monday 00:00 UTC to the next Monday), the server judges that week's sample: every rated task and up to 5 unrated ones per agent, the same pick `pickSample` makes, of tasks created inside that week, so an end bound is needed. Then the stale pairs (ADR 0183).
- **When:** as soon as the server sees that the last full week has not been judged: after Monday 00:00 UTC, or later if the server was down. Only the last full week; earlier ones are never caught up.
- **One switch:** it runs only while automatic labelling is on (`eval_labelling.enabled`). No new setting: judging exists here to feed labels and costs nothing itself. Switched off during a run, no new judge task starts, and the week counts as not done. Switched on again, it goes on.
- **Slow and steady:** the judge model `groq-oss` allows 8,000 tokens a minute and one item takes about 5,700. Four at once made 14 of 36 fail with 429. So judge one item at a time, at most one start a minute.
- **Failures:** an item that ends `unknown` because its judge task failed is tried again later in the same week's work, at most 3 tries in total. After that it is left as `unknown`, and the week can still end. A 413 (item too large) must not block the others.
- **Restarts:** the server restarts several times a day. A restart in the middle must not lose the rest of the week, judge finished items again, write duplicate rows or run two loops. What is left should follow from the stored judge rows wherever possible; store only what cannot be derived. A new table or column needs a migration at the next free version.
- **Out of the way:** it takes at most one of the server's turns, and an error is logged and tried at the next tick, as `startLabelling` does.
- The cap of $1 per sample call stays, applied per week.
- `evals judge` and `judge_sample` by hand behave as they do now. If one runs at the same time, no item is judged twice.
- **To see it:** `pnpm cli evals labelling` and `GET /api/evals/labelling` say which week is being or was last judged, how many of its items are done, how many failed for good, and when the next one starts. Additive fields only; no page change.

Reuse `pickSample`, `judgeItem`, the stale picks and the clock pattern of `startLabelling`. No general scheduler. Respect the layers (`test/layers.test.ts`).

## Tests

With a fake clock and judge, at least: a new week starts it once; the week's bounds; the switch off, and off then on during a run; one at a time and one a minute; a failed item retried and given up after 3; a restart in the middle; a server that was down on Monday; a hand-made sample at the same time; stale pairs after the week's items.

## Docs

- ADR `0185` with its index line (0184 is taken by PR #251).
- The Judging and Automatic labelling sections of `docs/guides/evals.md`, including that a week of about 150 items leads to about $20 of labelling at $0.13 each.
- One sentence in the Evals part of `CLAUDE.md`, and the status of this file.
