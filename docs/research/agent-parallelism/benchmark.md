# Benchmark: does fanning out help our agents?

Proposed 2026-12-31. The pilot ran the same day and changes round 1: read [pilot.md](pilot.md) first. The rest has not run. Findings behind it: [README](README.md). Method and arithmetic: [benchmark-method](sources/benchmark-method.md).

## Rules for every experiment

- **Three arms on the same cases.** *Solo*: one agent. *Solo+*: one agent given the money the fan-out arm spends. *Fan-out*. The deciding comparison is fan-out against solo+; against solo alone, a win may only mean that more money was spent.
- **Same start:** same commit, model and tools, and a clean repo for each trial. The repo holds one commit, so the fix cannot be read from the git history.
- **Average the trials of a case first**, then compare case by case. Trials of one case are not independent.
- **Blind the grader** to the arm. Tests and seeded bugs grade first, a judge only what they cannot.
- **The rule is fixed before the first scored run**, and an unclear result keeps the simpler way.

## Round 1

| | Experiment | Arms | Cases x trials | Deciding measure | Estimate |
| --- | --- | --- | --- | --- | --- |
| P | Pilot: check the arms, noise and real cost | all of R1 and R2 | 4 x 1 | none, not scored | $25 |
| R1 | Reads in one round | scout and architect, with and without the prompt line (two arms, no solo+) | 20 x 2 scout, 10 x 2 architect | time and cost, with answers no worse | $72 |
| R2 | Reviewer helpers | solo; solo+ (a second pass); today's lenses and validators | 24 x 2 | planted and known bugs found, false findings | $155 |

Total about **$250**. The estimates use our median costs: scout $0.26, architect $1.28, review without helpers $0.61 and with them $1.29. Reviews without helpers were probably of smaller diffs, so R2 may cost more; the pilot corrects this. R2 is 144 reviews at a median of 3.4 minutes, about 8 hours one at a time.

R2 comes first among the fan-out tests because review is where fan-out has the best chance: it is read-only, splits by lens, and planted bugs give a clear score.

**Cases for R2:** branches from this repo and one other of our own, one third small, one third medium, one third wide. Each has one to four known or planted bugs, and four have none, to count false findings. A finding is a hit, a true finding we had not listed, or false; the middle one is not a penalty.

## Round 2, only if round 1 leaves a reason

| Experiment | Arms | Estimate |
| --- | --- | --- |
| `test-writer` | builder with it, builder writing its own tests first | $80 for 20 cases x 2 |
| Split builds, wide changes only | one builder; one builder with the same money; two builders on separate files and a merge | $215 for 20 cases x 2 |
| Debugging hypotheses | solo; solo+; three read-only checkers | $170 for 15 cases x 2 |
| Forks in the reviewer | today's helpers against forks | after a trial shows that forks run under our gate |

## Decision rule

1. **Adopt for quality** if fan-out beats solo+ on the deciding measure with a 95% interval above zero, at no more than 1.25 times its cost.
2. **Adopt for speed** if elapsed time is at most 0.7 times solo's, the lower end of the interval on quality is above -15 points, and false findings rise by at most 0.5 per case.
3. **Otherwise keep one agent.**

R1 is adopted if time or cost falls by 15% or more and no more answers fail than before.

One early look at half the cases, stopping only at p of 0.005 or less.

## What it can and cannot show

With 24 cases and 2 trials, R2 detects a difference of about 22 points in success, assuming the noise in the method report. A real gain of 10 points will probably be missed. Cost and time differences of about 30% will show. The result holds for our repos, this step and these models.

## What must be built first

- **Arms.** An eval run always uses the agent as it is in the server's checkout. The simplest way is copies of the agent used only for the benchmark, such as `reviewer-solo`, removed afterwards.
- **Cases.** The reviewer has one case today and the scout and architect have none.
- **A one-commit workspace** for cases taken from a real repo, so the history is not there to read.
- **Per-helper numbers.** Tokens and time of each subagent are only in Claude's transcripts, not in the database. The benchmark can read them from there.
- **A comparison report:** per-case differences, interval, and cost and time ratios between two runs.
