# 0212. A review with only non-blocking findings passes

Status: accepted (2027-01-01)

Amends [ADR 0202](0202-a-verdict-counts-for-the-work-it-checked.md) (what passes) and [ADR 0119](0119-verification-loop-workflows.md) (how a loop reads a verdict).

## Context

`parseVerdict` read any `N findings` as a fail, also when the reviewer wrote that none of them blocks. `verified` then counted work as failed that needed nothing before merging. The human decided on 2027-01-01 that such a review is a pass.

## Decision

**The reviewer says it.** Its report opens with `Verdict: pass` or `Verdict: fail`, and the next line gives the number of findings. Pass means nothing has to be fixed before merging; fail means something has to, whether or not the reviewer calls it blocking. The findings are written as before. An explicit `pass` or `fail` decides, as before.

**Older `N findings` lines** pass only when all of these hold, and fail otherwise:

1. The verdict line says `nothing`, `none` or `neither` `blocks merging` (or `blocking`). For one finding, `does not block merging` or `not blocking` counts too.
2. The statement is not narrowed: no `alone`, `on its own`, `by itself`, `unless` or `but` right after it.
3. The line asks for no work: `should`, `must`, `recommend`, `worth`, `I'd`, `before merge`, `fix 1`, `fixing it` and the like.
4. The line holds no other `block` without a negation before it.
5. The paragraph under the verdict line does not ask for a fix before merging.
6. No item of the result is tagged `[blocking]`.

A bare `N findings` stays a fail. In doubt it fails: a wrong pass is worse than a wrong fail. The word lists are not meant to grow with every new wording, since new reports say `pass` or `fail`.

## Rejected

- A model or a fuller grammar to read the prose: the wording is now fixed at the source.
- Reading the whole result: the findings themselves suggest fixes, so nearly every result would fail.

## Consequences

- `verified` rises for agents whose reviews left only non-blocking findings, and both scorecard weeks are counted again on each read.
- A verification loop reads the same parser, so such a review now ends it.
- A request for a fix worded outside the lists, or further down than the paragraph under the verdict, reads as a pass in an older report.

Measured on the live database (2027-01-01, read through the page's read-only API), with the parser's rules copied into a script in the page, not the TypeScript function itself. Completed `reviewer` and `verifier` results:

| Verdict | Before | After |
| --- | --- | --- |
| pass | 116 | 196 |
| fail | 183 | 103 |
| unknown | 25 | 25 |

`verified` as pass/n, all time; agents not listed have none:

| Agent | Before | After |
| --- | --- | --- |
| builder | 47/155 | 99/155 |
| debugger | 0/2 | 1/2 |
| ml-engineer | 0/1 | 1/1 |
| model-evaluator | 0/1 | 0/1 |
| scout | 1/1 | 1/1 |
