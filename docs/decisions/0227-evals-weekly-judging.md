# 227. Weekly judging runs while automatic labelling is on

- Status: accepted
- Date: 2027-01-02

## Context

Automatic labelling ([ADR 0180](0180-evals-automatic-labelling.md)) picks up judged items by itself, but tasks are judged only when someone asks. Weekly judging was first built on 2026-12-25 (draft PR 316), for a free judge model with a low rate limit: one start a minute, and $1 a week. The judge is now Claude Sonnet ([ADR 0185](0185-eval-judge-on-sonnet.md)), at $0.024 to $0.045 a task.

## Decision

- While automatic labelling is on, the server judges the last full ISO week: the sample command's pick of that week's tasks, then the pairs that were stale when it ended. One item at a time. Earlier weeks are not caught up. The switch is labelling's: there is no new setting and no general scheduler.
- **The week's cap is $5**, not $1. A week of about 150 items costs about $4 to $5 at about $0.03 a task, so $1 would leave most of it unjudged. A judge task that did not complete is charged its whole budget. A week that reaches the cap ends with items not done, and the labelling view says so. The 40-item limit of a hand-made call does not apply.
- **No pace between starts.** One start a minute existed only for the old model's rate limit; one item at a time already takes at most one of the server's turns.
- An `unknown` whose judge task failed or was never made is tried again after the other items, 3 tries in all.
- Only a finished week is stored (`eval_judge_weeks`, schema version 33). Everything else follows from the judge rows and the judge tasks, so a restart goes on where it was.
- A judge task still open on the very same input is waited on, not made again. This holds for a hand-made sample too. The weekly judging also reads a task that ended with nobody left to write its row, instead of paying for it again.

## Consequences

- With labelling on, judging costs up to $5 a week, and the labelling it feeds about $0.07 to $0.14 an item under its own daily cap.
- A week the server does not finish before the next Monday is left as it is.
- Two hand-made samples at the same time no longer pay twice for an open judge task, but each writes its own row.
