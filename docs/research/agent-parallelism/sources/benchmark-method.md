# How should a small team benchmark "one agent alone" against "fan-out into parallel subagents" for $100 to $400?

As of December 2026. For engineers who own a Claude Agent SDK system with traces and an eval harness.

Statements marked *(calc)* are this report's own arithmetic or simulation, with the assumptions stated. Statements marked *(advice)* are design recommendations without a direct source. Everything else is cited.

## Summary

Run three arms on the same cases: single agent (A), single agent given the fan-out arm's budget (A+), and fan-out (B). The comparison that answers the question is B against A+, because B against A mixes coordination with extra compute. Buy cases before trials: 40 cases with 2 to 3 trials each is a sensible top end for $400, and it detects success differences of about 15 to 17 points, not 5 *(calc)*. $100 buys about 20 cases with 2 trials, which detects only about 24 points *(calc)*. Cost and wall-clock differences need far fewer runs, so expect a clear answer on economics and often an inconclusive one on quality. On current Opus and Sonnet prices, a subagent with a 10,000-token start-up prefix carries fixed overhead worth about 27,000 input tokens ($0.11 on Opus 5.6). That overhead falls to 20% of the subagent's cost only when it processes about 54,000 tokens of its own material *(calc)*. Fix the decision rule before the first run, and default to the single agent if the result is inconclusive.

## 1. Experimental design

### Three arms

| Arm | What it is | What it isolates |
|---|---|---|
| A | Single agent, normal settings | Today's baseline (equal task) |
| A+ | Single agent with B's median spend per case, through higher effort, a second attempt or a self-review pass | Value of extra compute alone (equal budget) |
| B | Lead agent plus parallel subagents | Compute plus coordination |

- Tran and Kiela (April 2026) found that single agents can match or outperform multi-agent systems when computation is normalised, on multi-hop reasoning with reasoning tokens held constant [1]. That is not a coding result.
- PACE (2026) says comparison with a greedy single pass "confounds coordination with extra samples and test-time compute". It credits a gain only against a baseline that uses at least as much of the declared resources [22]. Of 123 paired contrasts that beat a greedy pass, 53 became nonpositive against a sampled baseline [22].
- "Towards a Science of Scaling Agent Systems" also matched arms on total reasoning-token budget [2].

State which budget you equalise. Dollars are the best default here, because a token count treats a cache read and an output token as equal when their prices differ 100-fold (Section 5) *(advice)*. Set A+'s budget from B's median in the pilot, then freeze it.

Report two contrasts: **B vs A+** (primary: is fan-out worth it as a way to spend money?) and **B vs A** (secondary: what changes if we switch it on?).

### Pairing, order and blinding

- **Pair by case.** Every arm runs every case from the same commit, prompt, model version and tool versions. Pairing removes case difficulty from the comparison; Miller gives the paired standard error and shows it shrinks as the two arms' scores correlate [9].
- **Isolate.** Anthropic says each trial should start from a clean environment, and that shared state can artificially inflate performance [5].
- **Interleave.** Run the arms of one case close in time, in random order, rather than one arm on Monday and the other on Tuesday *(advice)*. Anthropic reports anecdotal variation of pass rates with time of day, and suggests running at multiple times and on multiple days [4].
- **Fix container resources.** Anthropic measured a 6-point gap between the most- and least-resourced setups on Terminal-Bench 2.0 [4]. Subagents running tests in parallel compete for the same CPU, so the arms need the same guaranteed resources and kill limits *(advice)*.
- **Blind the judge.** Strip arm names, subagent mentions and orchestration traces, and put outputs into one template *(advice; no source tested this)*. A June 2026 preprint found style to be the dominant judge bias and recommends normalising response formatting before judging [6].
- **Calibrate the judge.** Anthropic says LLM graders should be closely calibrated with human experts [5].

### Prompt-cache effects between trials

Caches can make the second run of a case cheaper than the first:

- The default lifetime is 5 minutes, refreshed free on each use [24]. A 1-hour lifetime is available at extra cost [24].
- Caches are isolated between organisations and, on the Claude API, between workspaces [24].
- Two requests share a cache only when model, speed and prefix match [25].

Pick one control *(advice)*: a separate workspace per arm, or a gap longer than the cache lifetime between trials with the same prefix. In either case also **re-price from the token split**: charge the first request of each agent as a cache write, whatever actually happened. Report this "cold" cost as primary and the actual cost as secondary. If production runs back to back, warm cost is the realistic figure, so state which you use.

### Rate limits as a wall-clock confounder

- Limits apply at organisation level, with optional lower workspace limits [28]. By inference, parallel subagents on one model draw on the same pool, as does anything else you run at the time.
- Cache reads do not count toward input tokens per minute by default; uncached input and cache writes do [28]. Fan-out is write-heavy at the start, so it uses more of the limit *(inference)*.
- A burst of requests within a few seconds can count as a sharp increase [28], which is the shape of a fan-out.

Log every 429 response and retry wait. Report wall-clock with and without retry time, and run one case at a time when measuring latency *(advice)*.

## 2. Statistics for few cases and noisy agents

### How noisy agents are

- Single-run pass rates on SWE-bench Verified varied by 2.2 to 6.0 points depending on which run was picked [10]. That was on 500 tasks; 40 cases will be noisier.
- About one agent-task pair in three is flaky across three datasets [11].

### Cases or trials?

Miller's minimum detectable effect is δ = (z_α/2 + z_β) · √((ω² + σ_A²/K_A + σ_B²/K_B) / n), for n cases and K trials per case [9]. Here ω² is the variance of the true difference between cases, and σ² is trial noise within a case. Trials shrink only the σ² part; cases shrink everything.

Detectable difference in points, at 80% power and two-sided 5%, assuming ω² = 0.05 and σ² = 0.10 per arm *(calc; replace both with your pilot values)*:

| Cases | K=1 | K=2 | K=3 | K=5 |
|---|---|---|---|---|
| 20 | 31 | 24 | 21 | 19 |
| 30 | 26 | 20 | 18 | 15 |
| 40 | 22 | 17 | 15 | 13 |
| 60 | 18 | 14 | 12 | 11 |

Worked example: 40 cases, K=3 gives 2.80 × √((0.05 + 0.2/3)/40) = 2.80 × 0.054 = 0.151, or 15 points.

At the same number of runs, 60 cases × 1 trial (18 points) beats 20 × 3 (21 points). K=2 is still the practical minimum, because without repeats you cannot estimate the noise. For scale, Miller's own example needs about 969 questions to detect 3 points, with ω² = 1/9 and no sampling noise [9].

### McNemar for pass/fail with one trial per case

The statistic uses only the discordant pairs: cases one arm solves and the other does not [8]. With few of them, use the exact binomial version. Smallest split that reaches p ≤ 0.05 *(calc)*:

| Discordant pairs | 5 | 6 | 8 | 10 | 12 | 15 | 20 |
|---|---|---|---|---|---|---|---|
| Wins needed | impossible | 6 | 8 | 9 | 10 | 12 | 15 |

Power of the exact two-sided test *(calc)*; the last column inverts the Connor approximation documented by SAS [8]:

| B-only / A-only wins | True gap | n=20 | n=40 | n=60 | n=100 | n=200 | n for 80% (Connor) |
|---|---|---|---|---|---|---|---|
| 25% / 5% | 20 pts | 0.20 | 0.57 | 0.80 | 0.96 | 1.00 | 57 |
| 30% / 10% | 20 pts | 0.17 | 0.44 | 0.63 | 0.88 | 1.00 | 77 |
| 15% / 5% | 10 pts | 0.03 | 0.17 | 0.31 | 0.54 | 0.88 | 155 |
| 20% / 10% | 10 pts | 0.05 | 0.13 | 0.22 | 0.37 | 0.70 | 234 |

So 40 single-trial cases detect a true 20-point gap only about half the time.

### Several trials per case: do not pool them

Trials of one case are not independent. The design effect is 1 + (m − 1)ρ, for cluster size m and intraclass correlation ρ [13]. With 3 trials and ρ = 0.6, it is 2.2: 120 runs carry the information of about 55 *(calc)*.

We simulated two arms with no average difference, where each case favours one arm or the other at random *(calc)*:

| Design | Pooled z-test (wrong) | t-test on per-case differences | Bootstrap over cases |
|---|---|---|---|
| 20 cases × 3 | 15% false positives | 5% | 6.5% |
| 40 cases × 3 | 14% | 6% | 6.4% |
| 20 cases × 5 | 22% | 4% | 5% |

**Recipe.** Average the trials to one score per case and arm. Take the per-case difference. Resample *cases* with replacement 10,000 times for a 95% interval. Use a sign-flip permutation test on the same differences for the p-value. The percentile bootstrap ran slightly too narrow in two of the three simulated designs.

### Cost and time need fewer runs

Compare the per-case log ratio of cost or time. If its standard deviation across cases is 0.5, then 40 cases detect 2.80 × 0.5/√40 = 0.22, a ratio of about 1.25 *(calc)*. A doubling of cost will be obvious.

### Stopping early

Testing after every observation and stopping at p < 0.05 can give a 26.1% false-positive rate in the worst case, according to Evan Miller's 2010 analysis [12]. Our simulation of evenly spaced looks at the usual 1.96 threshold gives 8.3% with 2 looks and 14.1% with 5 *(calc)*.

Plan exactly two looks, after half the cases and after all. Stop at the first only if |z| ≥ 2.797 (p ≤ 0.005); at the end require |z| ≥ 1.977 (p ≤ 0.048). This O'Brien-Fleming-style pair held the total error at 5.1% in our simulation, and equal thresholds of 2.178 held it at 5.0% *(calc)*. You may always stop for budget or a broken harness, as long as the reason does not depend on the scores.

## 3. What to measure

| Metric | Definition | Notes |
|---|---|---|
| Success | Hidden tests pass, averaged over trials per case | Primary |
| Defects found | Seeded or known bugs matched ÷ total | For review steps |
| False findings | Findings a human confirms as wrong, per case | Keep "correct but unlisted" separate |
| Cost per success | Total spend including failures ÷ successes | Bootstrap over cases |
| Wall-clock | Start to final answer | With and without retry waits |
| Critical path | Longest dependent chain: lead turns plus the slowest worker in each wave | Lower bound on latency |
| Work | Sum of all agents' active time | Work ÷ critical path = achieved parallelism |
| Token split | Uncached input, cache write, cache read, output; per agent and model | Needed for re-pricing |
| Duplicated reading | Tokens of file ranges read by two or more agents, beyond the first ÷ all file-read tokens | From tool calls in traces |
| Human attention | Minutes to accept, fix or reject, timed and blinded | On a sample of cases |

The definitions are this report's *(advice)*, with these supports:

- "AI Agents That Matter" (2024) says agent evaluations must be cost-controlled and proposes plotting accuracy against cost [3].
- CR-Bench (March 2026) labels each review comment a bug hit, a valid suggestion or noise [7]. SWE-PRBench reclassifies unmatched comments that are not fabricated as "plausible", and does not penalise them as hallucination [20]. Copy this three-way split, or fan-out will be punished for finding real bugs you had not listed.
- In the Agent SDK, `total_cost_usd` and `modelUsage` include subagent requests, but `usage` does not [29]. Reading `usage` would undercount arm B. The totals are client-side estimates, not billing data [29], and can omit the later spend of background subagents stopped at the wait cap [29].

**Cost per success, worked** *(calc; illustrative rates)*. A: 60% at $0.50 = $0.83. A+: 68% at $1.00 = $1.47. B: 70% at $1.00 = $1.43. A is cheapest per success, yet B buys each extra success over A for $0.50 ÷ 0.10 = $5. Whether that is worth it depends on the cost of a failure: at $60 an hour, five minutes of review also costs $5. Human minutes can therefore outweigh all token differences.

## 4. Building the cases

### From your own history

1. **Merged changes.** Choose merged pull requests that changed tests. Start from the parent commit, remove the new tests and keep them hidden. Require that they fail before the change and pass after it, and that the other tests keep passing *(advice, following the fail-to-pass and pass-to-pass scheme)*. SWE-smith's authors note that few merged pull requests both resolve an issue and meaningfully change tests [14], so expect a low yield.
2. **Seeded bugs.** SWE-smith keeps only injected bugs that break at least one passing test [14]. One of its methods, "PR mirroring", has a model revert a merged change in the current code [14]. This gives exact ground truth for review and bug-finding steps.
3. **Known-bug lists.** Take bugs fixed later and ask for a review of the commit that introduced them. Ground truth is real but incomplete, so use the three-way labels above *(advice)*.

Mix case sizes on purpose: about one third small, one third medium and one third wide (many files or modules), and tag each case before running *(advice)*. Section 5 implies that size decides the result, so an average over an accidental mix tells you little.

### Closing the leaks

- **Git history.** Cursor (June 2026, a vendor study) reported that 63% of successful Opus 4.8 Max resolutions on SWE-bench Pro retrieved the fix rather than derived it [15]. It put mining of the bundled `.git` history at 9% of trajectories [15]. With history and network sealed, that model's score fell from 87.1% to 73.0% [15].
- **Fix.** Delete `.git`, re-initialise as a single commit, and deny network access by default [15]. Also remove changelog entries, issue numbers and built artefacts that reveal the answer *(advice)*.
- **Training contamination.** For public repos, prefer changes merged after the model's training cutoff *(advice)*. OpenAI reported that all frontier models it tested were able to reproduce the original, human-written bug fix [16].
- **Your own memory.** Clear agent notes, stored traces and CLAUDE.md lines that mention the fix *(advice)*.

### Validate the graders

For each case, run the reference solution (must pass) and an empty change (must fail). Have a second person check that the prompt specifies everything the tests demand. Read the transcripts of failures: Anthropic says you will not know whether graders work unless you read transcripts and grades from many trials [5].

### Public benchmarks and their known problems

Use these for method, not as a substitute for your own cases.

| Benchmark | Known problem |
|---|---|
| SWE-bench Verified | OpenAI stopped reporting it on 23 February 2026 [16]. It audited 138 problems that o3 did not solve consistently; at least 59.4% of *those* had material test or description problems [16] |
| SWE-bench Pro | On 8 July 2026 OpenAI estimated about 30% of tasks are broken and retracted its recommendation [17]. Flaws: overly strict tests, underspecified prompts, low-coverage tests, misleading prompts [17] |
| Terminal-Bench 2.0 | The 2.1 paper (November 2026) found issues in 28 tasks, roughly a third [18]. Over 50% of failed trials ended in timeout [18], so time limits can decide a comparison |
| Martian code review | Vendor-run. Its authors warn of training-data leakage and that different LLM judges can score differently [19] |
| SWE-PRBench (review) | Judge agreement was κ = 0.75 on 30 items and 0.616 across judges on 127 comments [20] |
| SWE-QA (codebase questions) | 720 question-answer pairs [21]; the authors list Python-only scope, static snapshots and possible judge bias as limits [21] |

For codebase questions, grade against facts you can check automatically (file, symbol, call path) and use a judge only for the remainder *(advice)*.

## 5. Token economics of fan-out

### Official prices

USD per million tokens, read on 31 December 2026 [23]:

| Model | Input | 5-min write | 1-hour write | Cache read | Output |
|---|---|---|---|---|---|
| Opus 5.6 | 4.00 | 5.00 | 8.00 | 0.20 | 20.00 |
| Sonnet 5.6 | 2.00 | 2.50 | 4.00 | 0.10 | 10.00 |
| Haiku 5.5, prompt ≤ 100k | 0.10 | 0.125 | 0.20 | 0.01 | 0.50 |
| Haiku 5.5, prompt > 100k | 0.50 | 0.625 | 1.00 | 0.05 | 2.50 |

A 5-minute write costs 1.25× input and a 1-hour write 2× [23]. Reads on Opus 5.6 and Sonnet 5.6 cost 0.05× [23]. In input-token units both models therefore have the same shape: write 1.25, read 0.05, output 5. One rewritten token costs as much as 25 re-read tokens *(calc)*.

### Do subagents share the parent's cache?

- **Ordinary subagent: no.** Its first request does not read the parent's cache, because the prefixes differ; it warms its own [25].
- **Fork: yes.** It inherits the system prompt, tools and history exactly, so its first request reads the parent's cache [25].
- **Siblings.** A cache entry becomes available only after the first response starts, so requests sent together miss it [24]. In workflow fan-outs, Claude Code holds all but the first for up to 5 seconds by default [25]. We found no such statement for ordinary parallel subagents.
- **Lifetime.** Subagents get 5 minutes unless you choose longer, even on a subscription [25]. A worker that waits longer than that for a slow test run pays to write its prefix again.

### Start-up cost, with arithmetic

Anthropic publishes no start-up token count on the pages we read. Its illustrative main session loads 4,200 tokens of system prompt and 1,800 of project CLAUDE.md, among other items [27]. Measure your own prefix, **S**: it is the cache-write count on the subagent's first request, minus the task brief.

Assumptions *(calc)*: 10 turns; 500-token brief; 1,000-token summary; W = tokens of the worker's own material; worker output = 10% of W.

- Start-up: 1.25·S to write + 0.05·S × 9 re-reads = **1.7·S**
- Handoff: brief and summary are written once as output (5) and once into the parent's cache (1.25), 1,500 × 6.25 = 9,375. The worker also loads the brief, 500 × 1.25 = 625. Total **10,000**
- Useful work: 1.25·W + 5 × 0.1·W + 0.05 × W × 10/2 = **2.0·W**

| S (prefix) | Fixed overhead, input-token units | Opus 5.6 | Sonnet 5.6 | W where overhead = 50% | W where overhead = 20% | W where overhead = 10% |
|---|---|---|---|---|---|---|
| 5,000 | 18,500 | $0.074 | $0.037 | 9,250 | 37,000 | 83,000 |
| 10,000 | 27,000 | $0.108 | $0.054 | 13,500 | 54,000 | 122,000 |
| 20,000 | 44,000 | $0.176 | $0.088 | 22,000 | 88,000 | 198,000 |
| 40,000 | 78,000 | $0.312 | $0.156 | 39,000 | 156,000 | 351,000 |

**Reading it.** With a 10,000-token prefix, a subtask below about 13,500 tokens of own material is mostly overhead. Overhead stops dominating above that, and becomes minor above roughly 50,000. "Small" subagents that each read two files are the worst case. Trimming tools and CLAUDE.md for workers moves the threshold directly.

### When fan-out saves money

Doing the subtask inline has its own cost: the parent re-reads its context P on every turn, and carries W for its R remaining turns. Fan-out is cheaper when

**0.05·P·t + 0.05·W·R > 1.7·S + 10,000** (for t = 10 turns)

*(calc)*:

- S = 10,000, nothing after the subtask (R = 0): break-even at P = 54,000 tokens of parent context.
- Same S, W = 20,000, R = 20: the carried material alone costs 20,000, so break-even falls to P = 14,000.

A fresh parent with a small context should therefore usually do the step itself; a long-running parent with a large context can save by delegating. This assumes the inline version needs the same 10 turns. An agent that batches its reads needs fewer, which favours inline.

**Duplicated reading can erase the saving.** Five workers that each read the same 20,000 tokens write 80,000 redundant tokens: 80,000 × 1.25 = 100,000 units, or $0.40 on Opus 5.6 *(calc)*. That is nearly four start-ups.

## 6. Protocol template

Copy this, fill the brackets and commit it before the first scored run.

**Question.** For step [name], does fan-out beat a single agent given the same money?

**Conditions.** A, A+ and B as in Section 1. Same model for lead and single agent: [Opus 5.6]. Workers: [same model; cheaper workers are a separate experiment]. Same tools, commit, container resources and kill limit. Effort fixed per arm.

**Stage 0: pilot (about 10% of the budget).** 5 cases outside the scored set, 2 trials, arms A and B. Record cost per run, S, trial noise σ² and retry waits. Then set A+'s budget and fill the table in Section 2. Do not use pilot scores in the result.

**Cases and trials**, assuming $0.50 (A) + $1.00 (A+) + $1.00 (B) = $2.50 per case-trial *(calc; replace with pilot costs)*:

| Budget | Cases × trials | Scored runs cost | Detects (success) | Use it for |
|---|---|---|---|---|
| $100 | 18 × 2 | $90 | about 26 points | Cost, latency, large failures only |
| $200 | 36 × 2 | $180 | about 18 points | First real decision |
| $400 | 40 × 3 | $300 | about 15 points | Decision plus a size breakdown; leaves $100 for pilot, judge and reruns |

If budget is short, drop arm A before A+: your stored traces already describe A's cost.

**Run order.** Randomise case order; randomise arm order within each case; spread over at least 3 days; one case at a time; separate workspace per arm.

**Metrics.** Primary: success, B − A+. Secondary: cold cost, cost per success, critical path, false findings, duplicated reading, human minutes on 10 cases. Exploratory: results by case size.

**Analysis.** Per-case means, bootstrap over cases, sign-flip test. Invalid runs (infrastructure failures) are rerun for *all* arms of that case under a rule written now: [list error types]. Timeouts count as failures.

**Decision rule** (fixed in advance; thresholds are examples):

1. **Adopt fan-out for quality** if B − A+ is significantly above 0 and cold cost of B ≤ [1.25]× A+.
2. **Adopt fan-out for speed** if the lower 95% bound of B − A+ is above −[15] points, critical path is ≤ [0.7]× A+, and false findings do not rise by more than [0.5] per case.
3. **Otherwise keep the single agent.** An inconclusive result is a decision for the simpler system, not proof of equality.

**Stopping rule.** One interim look after half the cases: stop only if p ≤ 0.005. Final look: p ≤ 0.048. Stop at any time for spend above [90%] of budget or more than [10%] invalid runs, and report what was completed.

**Record.** Model IDs, SDK version, prompts, prices and date, per-agent token split, 429 count and transcripts.

## 7. Threats to validity

- **Low power.** At these sizes a real 10-point gain will usually be missed.
- **Unfair baseline.** An untuned A+ makes fan-out look good. Spend equal prompt-tuning effort on both arms.
- **Case selection.** Cases you remember are memorable ones; changes with good tests are not typical changes.
- **Leaks** through history, network, notes or training data.
- **Flawed tests** that reject correct solutions.
- **Judge bias** toward longer or better-formatted reports, which fan-out may produce more often.
- **Cache warmth, rate limits, shared CPU and time of day** affecting the arms unequally.
- **Client-side cost estimates**; reconcile the total against the bill once.
- **Many metrics.** Only the primary contrast has controlled error; the rest generate hypotheses.
- **Expiry.** A new model, SDK version or price list can reverse the result. Keep the cases and rerun.
- **Generality.** The result holds for this step, these repos and this fan-out design.

## Contrarian views

- **The equal-budget test may be the wrong question.** If latency or review quality is what you pay for, equal-task cost matters less than critical path and human minutes. This is our inference; the sources above argue for equal budgets [1][22].
- **A small benchmark may not be worth running for quality.** One study estimates 12 to 15 runs per variant on about 100 tasks to detect 3 points between harness variants [11], beyond this budget. A team that expects a small gain should measure cost and latency only.

## Where sources disagree

- **Position bias in judges.** The June 2026 preprint calls it negligible and found position swapping harmful on adversarial data [6]; older work reported it as strong, which we saw only in search results. Randomise order once per comparison, or avoid pairwise judging.
- **SWE-bench Pro.** In July 2026 OpenAI retracted its own earlier recommendation to adopt it [17]. We follow the later statement.
- **Effort and caching.** The API and Claude Code documentation appear to differ on whether changing effort invalidates the cache. Unresolved; keep effort constant within a run.

## Confidence and gaps

- Prices, cache multipliers and parent/subagent cache behaviour: **high** (official documentation).
- Equal-budget control: **medium-high** in principle (three papers), **low** for coding, where we confirmed no equal-budget study.
- Sample-size tables: **high** for the arithmetic, **medium** for your case, because ω² = 0.05 and σ² = 0.10 are assumptions. Normal approximations are rough below 40 cases.
- Break-even sizes: **medium**. They follow from official prices but depend on S, turn count and output share.
- Not found: an official start-up token count for subagents. One blog's figure of about 10,500 tokens appeared only in a search summary (the page returned an error), so 10,000 is used purely as an example.
- Not found: sources for judge blinding to the arm, human review time per arm, critical path in multi-agent coding runs, or a quantified rate-limit effect.
- Not covered: Greptile, Qodo, SWR-Bench and CodeRepoQA; formal e-value methods for sequential testing (leads only).
- Single-source claims: the Cursor leak figures (a vendor), the Terminal-Bench 2.1 audit (its maintainers), the PACE counts (abstract only).
- Most pages were read through a summarising fetch tool; check wording before quoting externally.
- Citation check: five pages were re-read live (pricing, Claude Code caching, Cursor, flaky pairs, OpenAI on Verified). Other citations were checked only against the research notes. Four sentences were corrected afterwards and not re-checked, because the budget was spent: the 26.1% worst case, the network rule, the OpenAI bug-fix reproduction and the SWE-bench Pro retraction.
- Weakly supported: the CR-Bench label scheme [7] and the "12 to 15 runs" estimate [11] rest on paraphrase; the latter's paper is not consistent about its unit (abstract versus Section 8).

## Rerun inputs

- Question: How should a small team benchmark "one agent does the step alone" against "the agent fans out into small parallel subagents", on its own repos and a budget of roughly 100 to 400 dollars? As of December 2026.
- Date: 31 December 2026.
- Queries: listed in `findings/1.md` to `findings/5.md` and `ledger.md`.
- Budget: $2.40; 4 workers, 1 gap worker, 1 checker. Calculations ran as one seeded JavaScript simulation (2,000 to 3,000 repetitions per design, 400,000 for the stopping rules).

## Sources

1. Tran and Kiela, April 2026. https://arxiv.org/abs/2604.02460
2. Towards a Science of Scaling Agent Systems, v3, 8 April 2026. https://arxiv.org/html/2512.08296
3. AI Agents That Matter, 1 July 2024. https://arxiv.org/html/2407.01502
4. Anthropic, infrastructure noise, 5 February 2026. https://www.anthropic.com/engineering/infrastructure-noise
5. Anthropic, Demystifying evals for AI agents, 9 January 2026. https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents
6. LLM judge bias study, v2, 24 June 2026. https://arxiv.org/html/2604.23178
7. CR-Bench, March 2026. https://arxiv.org/html/2603.11078v1
8. SAS/STAT power documentation, McNemar, undated. https://support.sas.com/documentation/cdl/en/statug/68162/HTML/default/statug_power_details57.htm
9. Miller, Adding Error Bars to Evals, 1 November 2024. https://arxiv.org/html/2411.00640
10. Run-to-run variance on SWE-bench Verified, v4, December 2026. https://arxiv.org/html/2602.07150
11. Flaky agent-task pairs, 27 December 2026. https://arxiv.org/html/2612.47484
12. Evan Miller, How Not To Run an A/B Test, 18 April 2010. https://www.evanmiller.org/how-not-to-run-an-ab-test.html
13. Wikipedia, Design effect, undated. https://en.wikipedia.org/wiki/Design_effect
14. SWE-smith, v2, 21 May 2025. https://arxiv.org/html/2504.21798
15. Cursor, reward hacking in coding benchmarks, 25 June 2026. https://cursor.com/blog/reward-hacking-coding-benchmarks
16. OpenAI, Why we no longer evaluate SWE-bench Verified, 23 February 2026. https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/
17. OpenAI, Separating signal from noise in coding evaluations, 8 July 2026. https://openai.com/index/separating-signal-from-noise-coding-evaluations/
18. Terminal-Bench 2.1, 5 November 2026. https://arxiv.org/html/2611.08417
19. Martian code review benchmark, undated. https://github.com/withmartian/code-review-benchmark
20. SWE-PRBench, March 2026 (from arXiv number). https://arxiv.org/html/2603.26130
21. SWE-QA, v2, September 2025 (from arXiv number). https://arxiv.org/html/2509.14635v2
22. PACE, November 2026 (from arXiv number). https://arxiv.org/abs/2611.17610
23. Anthropic pricing, accessed 31 December 2026. https://platform.claude.com/docs/en/about-claude/pricing
24. Anthropic prompt caching, accessed 31 December 2026. https://platform.claude.com/docs/en/build-with-claude/prompt-caching
25. Claude Code prompt caching, accessed 31 December 2026. https://code.claude.com/docs/en/prompt-caching
26. Claude Code sub-agents, accessed 31 December 2026 (background, not cited). https://code.claude.com/docs/en/sub-agents
27. Claude Code context window, accessed 31 December 2026. https://code.claude.com/docs/en/context-window
28. Anthropic rate limits, accessed 31 December 2026. https://platform.claude.com/docs/en/api/rate-limits
29. Agent SDK cost tracking, accessed 31 December 2026. https://code.claude.com/docs/en/agent-sdk/cost-tracking
