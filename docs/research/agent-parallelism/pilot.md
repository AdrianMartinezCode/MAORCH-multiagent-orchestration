# Pilot: what the first $25 showed

Run on 2026-12-31: 22 trials for $24.41, on a separate copy of the server with its own database and port. The plan was [benchmark.md](benchmark.md), stage P. It is **not scored**: one trial per case, too few cases to decide anything. The budget ran out before 4 of the 6 architect trials.

## Reviewer: helpers cost 1.7 times as much and found the same known bugs

Three changes with 6 known bugs (4 real ones fixed later, 2 planted), and one change with none known. The reviews were read without knowing which arm wrote them.

| Four cases | Solo | Solo, second pass | Helpers (lenses and validators) |
| --- | --- | --- | --- |
| Known bugs reported, of 6 | 5 | 4 (a fifth seen and dismissed) | 5 |
| Findings shown to be false | 0 | 0 | 0 |
| Cost | $4.83 | $4.58 | $8.22 |
| Time outside tests, the 3 cases measured in every arm | 225 s | 228 s | 400 s |
| Files opened again | 0 of 32 in 3 cases | 0 of 31 in 4 cases | 95 of 142 in 4 cases |

- **One bug was missed by every arm:** the branch name and pull request text are published without the secret scan. The helpers' review noticed part of it and set it aside.
- **The helpers found one more real bug:** the push runs from the `.git` folder, so a repo with a relative `core.hooksPath` (Husky) skips its `pre-push` hook. Reproduced with plain git. Solo raised it as an open question; the second-pass arm did not. The same push is still on `main` (checked at the head of 2026-12-31).
- **Test-gap findings hold where tried:** three guards in the push code were removed one at a time and all 141 sweep tests still passed. The other test-gap findings were not tried.

## Scout and architect: the prompt line did not change how they read

| | Without the line | With it |
| --- | --- | --- |
| Scout, 4 questions: cost | $1.27 | $1.25 |
| Scout: time | 216 s | 229 s |
| Scout: reads per round, mean | 1.08 | 1.09 |
| Scout: key files named | all | all |
| Architect, 1 request: cost, time, reads per round | $1.97, 197 s, 1.18 | $2.29, 178 s, 1.38 |

Asking for parallel reads is not enough for the scout. The questions were also too easy: both arms named every key file. The two architect specs reached almost the same design.

## The full test run blocks every review

All 12 reviews ran `pnpm check` and lost about 10.5 minutes to its 10-minute command limit, with no full result. That was 65 to 85% of each review's time, and it pushed one review past the 15-minute turn limit.

One file causes most of it: `test/gate-trace-golden.test.ts` took **351 s run alone** on the unmodified repo, for 30 tests. Vitest runs files in parallel, but the tests of one file in turn. Splitting the file should help every agent that runs the full check. The older commits used as review cases were not timed file by file.

## What the pilot got wrong

- **The second-pass arm is not "solo+".** It spent no more than solo, so there was no equal-money comparison.
- **Noise between trials is unknown**, because no case ran twice.
- **The "clean" change was not clean:** all three arms found the same true, minor gap in a guide.
- **Case difficulty:** solo already found 5 of 6, which leaves little room to see an improvement.

## Changes to round 1

At the real costs (review $1.21 solo and $2.06 with helpers, scout $0.32, architect about $2.13), round 1 as planned would cost about **$365**, not $250.

1. **Drop R1.** A prompt line shows no sign of working. If we want parallel reads, give agents a tool that reads several files in one call, and test that.
2. **Fix the slow test first.** It hides time differences and causes timeouts.
3. **Shrink R2 to about $80:** 12 harder, wider changes, 2 trials each, solo against helpers. The two solo reviews of a case, merged, are the equal-money arm at no extra cost ($2.42 against $2.06).

The kit (arms, cases, driver, results) is kept outside the repo.
