# 0202. A verdict counts for the work it checked

Status: accepted (2026-12-28)

Amends §2 of [ADR 0162](0162-evals.md): which verdict a scorecard's `verified` counts.

## Context

The scorecard query (`CHECKS`) paired a maker's first task under a parent with the earliest later checker (`reviewer` or `verifier`), whoever worked in between. In `architect > builder > reviewer` (34 parents) and `… > builder > reviewer > builder > reviewer` (16 parents), architect and planner got the verdicts on builder's work.

Many checker results that held a judgement also read as `unknown`, because `parseVerdict` read only the first line.

## Decision

Within one parent, ordered by `created_at`, `rowid`. A checker is a `reviewer` or `verifier` task that is not failed or canceled; a maker is any other sibling.

1. **A checker is about at most one maker task created before it.** If its input names `agent/<agent>@task@<id>` of sibling maker tasks, it is about the latest created of those. Else, if it names some other task's branch, it is about nothing. Else it is about the nearest maker before it.
2. **First try.** A maker task counts only if no earlier checker under that parent was about the same agent's work.
3. **Its verdict is the earliest checker about it.** While that checker runs, or when its verdict is `unknown`, the task is left out of `n`.

Several builder pieces checked together: the last one holds the one verdict, since its branch holds the stacked work. Which piece caused a fail cannot be known from stored data.

**The verdict line** (`parseVerdict`, shared with [verification loops](0119-verification-loop-workflows.md)) is the first line that starts with `Verdict` once markdown marks are off, list and heading marks included, so a title or a preamble may come before it. Under a `## Verdict` heading with no value, the value is the next line. A count may be a word (`one` to `ten`) and may have one word before `findings` (`2 minor findings`); `I found one Minor issue` reads too. A zero with such a word (`0 blocking findings`) stays `unknown`.

What passes is unchanged: `pass`, `no findings` and `0 findings`. `N findings, none blocking` still reads as a fail. No verdict words were added: `approve`, `merge`, `fix first`, `no blocking findings`, `4 bugs` and a result with no `Verdict` line stay `unknown`.

## Rejected

- A verdict for every piece of a batch: one verdict would count several times.
- No verdict for a batch: it drops a common case.
- Pairing across parents.

## Consequences

- `n` is smaller. Architect and planner usually show none.
- A new, independent piece by the same agent under the same parent, after a verdict about its work, counts as rework.
- A check that names no branch, right after a helper such as `scout`, is about the helper.
- Signals need no change: both weeks are counted again on each read.
- A verification loop reads the same parser, so a result in one of the forms above now passes or fails there too, where it was `unknown`.

Measured on the live database (2026-12-28), `verified` as pass/n:

| Agent | Before | After |
| --- | --- | --- |
| architect | 33/83 | 0/0 |
| builder | 40/123 | 42/133 |
| planner | 2/22 | 0/0 |
| debugger | 0/2 | 0/1 |
| scout | 1/4 | 1/1 |
| ml-engineer | 0/1 | 0/1 |

Of 273 completed checker results, pass went from 90 to 100, fail from 134 to 151 and `unknown` from 49 to 22. No result that read as pass or fail changed.
