# 0209. The reviewer works alone, and a risky change gets two reviews

- Status: accepted
- Date: 2026-12-31
- Amends: [0076](0076-dev-agent-roster.md), [0086](0086-dev-agents-use-packages.md), [0127](0127-shared-skills-architecture-fit.md)

## Context

The `reviewer` started one `bug-hunter` subagent per lens and one `finding-validator` per candidate finding ([0076](0076-dev-agent-roster.md)).

A benchmark on 2026-12-31 compared one review with those helpers against plain reviews by one agent, on six real changes from this repo with 12 known bugs. The reviewer ran on Opus in every arm, and the helpers on Sonnet, as they were set up:

| | One review with helpers | One plain review, average | Two plain reviews, merged |
| --- | --- | --- | --- |
| Real bugs found | 19 | 19 (22 and 16) | 24 |
| Findings shown to be false | 0 | 0 | 0 |
| Cost | $13.12 | $7.96 | $15.92 |

Helpers were ahead in no case, and 60% of their file opens were of a file already opened in that review. Two plain reviews find different bugs, so merging two is worth its price when a miss is costly. The benchmark has limits: six cases, one repo, graded by the session that ran it. It tested the helpers as they were, so it does not say how helpers on Opus would do.

## Decision

- **The `reviewer` works alone.** `subagents:` and `agents/reviewer/subagents/` are removed. It goes through the diff itself once per lens, then tries to disprove each candidate with confidence 80 or more. The helpers' remaining useful rules are in its `review-method` skill.
- **One review is the default; a risky change gets two.** A change is risky when a miss is costly or hard to undo. The `lead` then creates two `reviewer` tasks with the same input, neither mentioning the other, and merges their findings: one both report counts once, and one only one reports still counts. The list of risky changes and the exact rule are in the "Reviews" section of [team `dev`'s charter](../../teams/dev/team.md); `dev-change`, `verify-change` and `adaptive-change` point there.
- **No limit is raised.** Two reviews at once fit `max_open_tasks(4)` (`rules/core/limits.pl`) and the reviewer's `max_concurrent_tasks: 2`. If the reviewer is busy, the second task queues.

## Consequences

- In the benchmark, one plain review cost $7.96 against $13.12 with helpers and found as many bugs on average. The two plain runs found 22 and 16, so one review varies.
- A risky change pays for two reviews: $15.92 and 24 bugs found, against $13.12 and 19 with helpers.
- Known limitations, with the code deliberately unchanged:
  - The `verify-change` page keeps only one check per step file in an iteration (`src/core/app/queries/verification-loop-runs.ts:184`), so it can show "pass" while the other review failed.
  - An `adaptive-change` plan step takes its status from its newest task (`src/features/plans/app/plan-view.ts:122`), so it can show "done" while the first review still runs.
  - `verify-change`'s `budget_usd: 8` is unchanged, so two reviews per iteration can exhaust the loop sooner.
  - The evals `verified` score reads only the first checker task after a build (`src/features/evals/adapters/out/sqlite/sqlite.ts`), so the second review's verdict does not count there.
