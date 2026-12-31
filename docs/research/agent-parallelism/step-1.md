# Step 1: do review helpers find more than two plain reviews?

Agreed on 2026-12-31 after the [pilot](pilot.md), in place of round 1. This page was written before any of its reviews ran.

- **Cases:** six changes from this repo's own history, 436 to 1,384 added lines, holding 12 bugs that were found and fixed later. Each repo holds one base commit and the change, with the original commit message.
- **Arms:** each case gets two solo reviews and one review with today's lenses and validators. The reviewer runs on Opus in every arm; the helpers run on Sonnet, as they are set up today. (Corrected after the run: this first said "on the same model".)
- **Equal money:** the two solo reviews of a case are merged (a bug counts if either reports it) and compared with the one review with helpers.
- **Start:** after the slow test fix lands (PR 279, the same day).
- **Tests:** every arm is told not to run the full suite, only named test files, typecheck and lint. This replaced the plan to copy the fix into the cases, before any review ran: with the fix, a full check still passes the 10-minute limit. So this step says nothing about time spent in full checks.
- **Budget:** $30. A case starts only if all three of its reviews are expected to fit, so a budget stop leaves whole cases.

**Grading.** Reviews are read without the arm's name. A finding is a known bug, a new true bug (checked by running it or in the code), or false. A bug that a review mentions and sets aside does not count. Missing tests and documentation are counted apart and do not decide.

**Rule.**
- Helpers find more real bugs (known plus new) in total than the two merged solo reviews: propose step 2, six more cases for about $27.
- Otherwise stop, and propose the simpler reviewer.

**Limits.** Six cases show only a large difference. All come from one repo, and two of them from the same feature.

## Result: helpers found fewer bugs, so stop

Run on 2026-12-31: all 18 reviews finished, for **$29.04**.

| Six cases | One review with helpers | Two solo reviews, merged | One solo review, average |
| --- | --- | --- | --- |
| Real bugs | **19** | **24** | 19 (22 and 16) |
| of them, known before (of 12) | 4 | 6 | 4.5 (6 and 3) |
| Findings shown to be false | 0 | 0 | 0 |
| Cost | $13.12 | $15.92 | $7.96 |
| Average time per review | 232 s | two of 176 s | 176 s |

| Case | Helpers | Two solo, merged |
| --- | --- | --- |
| schedule | 1 | 1 |
| watchdog | 5 | 6 |
| notereview | 2 | 3 |
| waiter | 5 | 5 |
| sweeprules | 3 | 6 |
| sweepplan | 3 | 3 |

- **By the rule, stop.** Helpers were ahead in no case. One review with helpers found as many bugs as one plain review, at 1.65 times the cost.
- **A second plain review does add something.** The two solo reviews differ from each other: merged they found 24, against 22 and 16 alone. Helpers found 4 bugs that neither solo review reported.
- **Six known bugs were missed by every review**, among them a wake that is lost, a waiter that gives up on a server error, and an ignored `.env` treated as rebuildable. More reviewers of the same kind do not fix that.
- **Helpers reread:** 148 of 248 file opens were of a file already opened in the same review.

**How sure is this**
- This tested today's helpers, which run on Sonnet. It does not say how helpers on Opus would do; they would cost more.
- Six cases from one repo, graded by the session that ran the test. The arm's name was hidden, but some reports give it away by naming their validators.
- The merged solo reviews cost 1.21 times as much as helpers, so the money is not quite equal. The single solo review, at 0.61 times the cost, is the safer comparison: 19 against 19.
- Counting related scan gaps one by one favours the solo side. Counted as one finding per arm, it is 17 against 19.
- New bugs were confirmed by running the code for the `schedule` and `sweeprules` cases, and by reading it for the others.

**Proposal.** The `reviewer` works through its lenses alone, without helpers. For a risky change, the lead asks for two separate reviews and merges them. Built the same day: [ADR 0209](../../decisions/0209-reviewer-works-alone.md).

## Bugs found on the way

The scan before a sweep's push let these through. Reproduced on `main` and fixed the same day (PR 282):

- a key right after a written `\n`, or after `:-` in `${VAR:-key}`;
- a URL with a password after `:-`, with an `@` in the user name, or with a password that starts with `$` and a letter;
- a URL that holds only a token;
- env files such as `prod.env`.

Still open, seen in the code but not run: a held commit can be published by another item built on top of it, and an error while preparing a note review locks that feedback until a restart.
