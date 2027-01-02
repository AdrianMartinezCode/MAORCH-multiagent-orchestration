# Which parallel techniques measurably improve software-engineering agents, step by step, and what do they cost?

As of December 2026. For an engineer running a lead agent that hands steps to specialist agents.

## Summary

The best-measured gain is in building: sampling many attempts and selecting one. R2E-Gym-32B went from 34.4% to 51.0% on SWE-bench Verified with 26 attempts, but any-of-26 was 64.4%, so the selector lost much of the gain [9]. In code search, parallel tool calls inside one agent cut Haiku 4.5's search time by 60% and its tokens from 270k to 110k, measured on localization only [2]. In review, merging 10 passes raised F1 from 15.25 to 21.91, mostly through recall [17]. Splitting a change over several writers has mixed evidence: one managed setup gained 3.7 to 26.3 points at 1.7 to 4.3 times the cost and ran slower, while two cooperating peers did about 50% worse than one agent [13][14]. Extra judges add less than their number suggests: nine judges were worth about two independent votes, though not on code [32]. For debugging with parallel hypotheses that each run an experiment, I found no controlled measurement.

Two cautions apply throughout. Most sources are preprints or vendor posts. "Points" means percentage points, and figures marked † are my own arithmetic from the source's numbers.

## 1. Code search and context gathering

**Parallel tool calls inside one agent.** FuseSearch compared sequential and parallel search on 386 SWE-bench Verified localization tasks. With Haiku 4.5, file F1 rose from 72.48 to 82.71, time fell from 90.3 s to 36.2 s, and tokens fell from 270k to 110k [2]. A trained 4B model gained less: F1 78.82 to 84.65, time 8.03 s to 5.43 s [2]. This is finding the right files, not solving the task.
- *Fails when* parallelism is forced: over 34.9% of tools in enforced parallel execution added nothing [2].

**A small trained explorer as subagent.** FastContext puts a 4B explorer in front of a main agent. With GPT-5.4 the score went from 46.0 to 48.5 on SWE-bench Pro, with 14.3% fewer main-agent tokens, and from 71.7 to 74.7 on SWE-bench Multilingual, with 26% fewer [1]. Using GPT-5.4 itself as the explorer scored higher on SWE-bench Pro, at 51.5 [1]. Those token figures leave out the explorer. Counting it, total tokens on Multilingual fall about 10%†, while API cost falls from $282.47 to $213.44† [1]. The end-to-end table gives no wall-clock time.
- *Fails when* the explorer is weak or too broad. A less-trained 4B explorer took Kimi-K2.6 from 76.3 to 75.3, and one broad answer raised main-agent tokens from 2,045k to 3,604k on a single task [1].

**Fast search models.** Cognition says SWE-grep makes 8 parallel calls per turn, and that going from 4 to 8 calls cut search turns from 6 to 4 at equal quality [3]. This is a vendor claim on an internal evaluation. I got no end-to-end success figure.

**Parallel search subagents.** I found no measurement on a coding benchmark. The usual figure, 90.2% better than a single agent, is Anthropic's internal *research* evaluation, where multi-agent runs used about 15 times the tokens of a chat (single agents about 4 times) [4]. Anthropic reports duplicated searches as a failure, and says most coding tasks have fewer parallelizable parts than research [4].

## 2. Planning and specification

**Several different plans.** PlanSearch generates varied natural-language plans before coding. With Claude 3.5 Sonnet on LiveCodeBench it reached 77.0% pass@200, against 60.6% for plain repeated sampling [5]. Both allow 200 tries, no judge picks the plan, the tasks are competitive programming, and planning cost is not reported.

**Debate.** SWE-Debate resolved 41.4% of SWE-bench Verified with DeepSeek-V3-0324, against 38.8% for SWE-Agent and 37.2% for its own version without debate [6]. I did not find its cost. On general reasoning, a study of 5 debate methods, 9 benchmarks and 4 models found that debate often fails to beat chain-of-thought or self-consistency despite using much more compute, and that mixing models helps [7].

**Critique.** An EMNLP 2026 paper trains a separate 4B or 8B planning critic to guide a larger coding agent. It reports resolved rates on SWE-bench Verified improved "by" 14.4% for GPT-OSS-120B and 16.0% for GLM-4.7-Flash; the abstract does not say whether these are points or relative changes [8]. The critic is trained, so this does not show that a prompted critic works.

**Independent drafts plus a judge.** I found no measurement. *Known failures:* correlated errors (section 6) would apply to drafts from one model, but that is my inference, not a measured result for plans.

## 3. Building

**Best-of-N with selection.**

| Study | Setup | One attempt | Selected | Any correct (oracle) |
|---|---|---|---|---|
| R2E-Gym [9] | R2E-Gym-32B, N=26, SWE-bench Verified | 34.4% | 51.0% | 64.4% |
| CodeMonkeys [10] | Claude 3.5 Sonnet, 10 candidates, SWE-bench Verified | 45.8% (random pick) | 57.4% | 69.8% |
| S* [11] | o1-mini, CodeContests (not repository work) | 32.7% | 48.5% | 58.2% |

- *Selector type.* In R2E-Gym, execution-based selection alone reached about 43.7% and a trained verifier alone about 42.8%; combined they reached 51.0% [9]. In S* with 8 samples, public tests gave 53.8, generated tests 53.1, an LLM judge 55.6, and inputs synthesised to tell two candidates apart 57.5 [11].
- *Cost.* Cost grows with N, so N=26 means about 26 times the editing runs†. CodeMonkeys cost about $2,300 for 500 issues ($4.60 each†); selection was only $131.95 of it [10].
- *Flattening.* R2E-Gym gained 1.6 points† between 16 and 26 attempts [9]. S* plateaued beyond 32 [11].
- *Different agents instead of repeats.* DEI selected across different agents on SWE-bench Lite: 34.3%, against 27.3% for the best single one [12].
- *Fails when* the selector is weak. In R2E-Gym, for most problems under 20% of generated tests separated good from bad patches, and on some problems up to 10% were "toxic" tests that favour wrong ones [9].

**Splitting one change over several writers.** CAID uses a manager plus engineers in separate git worktrees. Across three models and two benchmarks, all six comparisons improved, and all six were slower [13].

| CAID with Sonnet 4.5 [13] | Score | Runtime | Cost |
|---|---|---|---|
| PaperBench, 2 engineers | 57.2 to 63.3 | 1,804 s to 2,080 s | 2.8x† |
| Commit0-Lite, 4 engineers | 53.1 to 59.1 | 693 s to 1,583 s | 4.3x† |

The largest gain, 10.4 to 36.7, came from a weaker starting point (MiniMax 2.5) [13].
- *Fails when* isolation is only an instruction (55.5%, below the single agent's 57.2%) or when there are too many writers: 8 engineers did worse than 4 [13].
- *Fails when* peers must coordinate. In CooperBench, two agents each building a feature in the same repository succeeded 25% of the time with GPT-5 and Claude Sonnet 4.5, about 50% below one agent doing both [14]. On 46 tasks success fell from 68.6% with two agents to 30.0% with four [14].

**Tests by a separate agent.** AgentCoder's independent test designer gave 79.9% on HumanEval, against 71.3% when one conversation wrote both code and tests; test accuracy was 87.8% against 61.0% [15]. These are single functions with an older model. I found no repository-level comparison. A related result: prompting GPT-5.2 to write more tests left it at 359 of 500 solved, with 19.8% more output tokens [16].

## 4. Review

**Repeated passes, merged.** On SWR-Bench (1,000 pull requests), merging 10 Gemini-2.5-Flash passes raised F1 from 15.25 to 21.91 and recall from 13.91 to 30.44 [17]. Single-pass precision was 16.88 [17]. The paper's merged precision was not found, but its F1 and recall imply about 17.1†, so merging finds more without making comments more reliable. Five passes reached F1 20.48 for about $0.0037 per pull request, and gains shrink after that while cost keeps rising [17]. One pass of the stronger Gemini-2.5-Pro cost about $0.0059 and scored 19.38 [17].

**Different lenses.** Kodus, a vendor using its own benchmark over 21 models, reports that nine extra specialist reviewers added 8.7 points of recall, cut precision by 10 points and cost about 2.4 times as much [18].

**Voting.** Cursor's early Bugbot ran eight parallel passes with shuffled diff order, a majority vote and a validator [19]. Its resolution rate rose from 52% to over 70%, but over many changes, so voting's share is unknown [19].

**A separate validator.** I found no ablation on pull-request review. Two neighbouring tasks show the trade:

| Task | Precision or false positives | Recall |
|---|---|---|
| Smart-contract audit, Sonnet 4.5, verifier added [22] | precision 23.18% to 52.64% | 92.45% to 78.92% |
| Security scanner triage, OWASP Benchmark [23] | false positives 560 to 64 | down 3.1% |

- *Fails when* the filter drops true findings: with Haiku 4.5 the audit verifier cut recall from 84.62% to 61.69% [22].

**Production figures.** Anthropic says its multi-agent Code Review raised pull requests with substantive comments from 16% to 54%, has under 1% of findings marked incorrect, and averages $15 to $25 and about 20 minutes per review [20]. It does not isolate the verifier. "Marked incorrect" is not precision: a rival tool's authors measured Claude Code with Claude Opus 4.6 at 7.23% precision and 28.90% recall on 200 pull requests [21].

## 5. Debugging

**Parallel hypotheses, each with an experiment.** Two searches found no controlled measurement.

**Parallel analysts without experiments.** On 12 past incidents with Claude Sonnet 5, several analysts put the faulty file in the top three in 10 cases, against 8 for one agent. Median cost was $8.69 against $0.94, or 8.5 times per case [24]. Twelve cases are too few to be sure of the difference.
- *Fails when* findings are ranked by agreement: a correct hypothesis found by only one analyst can be demoted [24].

**Tree search over hypotheses.** LATS-RCA reached 91.3% on 100 cases with Claude Sonnet 4.5, against 39.8% for a single agent, at 156K tokens against 41K (3.8x†) [25]. It is not a set of independent parallel agents, and nothing isolates the effect of the number of hypotheses.

**Repeated diagnosis, merged.** AutoFL (gpt-3.5-turbo, 2024) says merging runs improves fault localization "by a large margin" [26]. I could not get the figure. Five runs took 87.2 s against 16.4 s for one, and agreement between runs tracked correctness (Spearman 0.57 on Defects4J) [26].

## 6. Verification

**Generated tests as a gate.** Existing tests often pass wrong patches. UTBoost's generated tests exposed 345 such patches in SWE-bench results [27]. SWE-ABS's strengthened tests rejected 19.71% of previously passing patches and lowered the top score from 78.80% to 62.20% [28]. Neither gives a cost I could find. Tests the agent writes *while working* are different: asking six models for more or fewer moved results by 0 to 13 tasks of 500, not significant [16].

**Fresh-context checking.** On 30 artifacts with 150 planted errors, review in a fresh session scored F1 28.6%, against 27.1% for self-review in the same session (not significant) and 21.7% for repeated self-review (significant) [29]. The cost is one extra session. It is a single-author preprint, and only part of the material is code.

**Different models against the same model twice.** In the same author's follow-up, one same-model plus one cross-model review caught 56.7% of errors, against 42.7% for two same-model reviews [30]. It did not significantly beat two calls to the stronger model, so diversity and strength cannot be separated [30].

**Several judges.** Nine frontier judges from seven model families gave about two independent votes' worth of information, and the best single judge matched or beat the panel in every condition [32]. The older PoLL study found the opposite, that a panel of small models outperforms one large judge at over seven times lower cost [33]. Neither tests code.
- *Fails through* correlated errors. On one leaderboard, models agreed 60% of the time when both were wrong; larger, more accurate models stayed correlated even across providers [31].

## 7. Model tiering

| Setup | Cost | Success |
|---|---|---|
| Haiku 4.5 lead, small open read-only workers, SWE-bench Pro, 100 tasks [34] | −13.6% (median) | 30% to 31% |
| Kimi 2.6 lead, same workers [34] | −13.0% (median) | 43% to 41% |
| Haiku 4.5 lead, same workers, code review benchmark [34] | −44.8% | 18% to 15% |
| Sonnet 4.6 with Opus 4.6 advisor, SWE-bench Multilingual, vendor claim [35] | −11.9% vs Sonnet alone | +2.7 points |
| Gemini 3 Flash consulting 3.1 Pro, 50 SWE-bench Verified tasks [36] | $22.09 vs $45.90 for Pro alone | 48% vs 62% |

- *Saved:* 12% to 14% on the general coding rows measured against the same lead or executor working alone, and about half against the strong model alone.
- *Lost:* in the Gemini study, 14 points against the strong model, though Flash alone managed only 18% [36].
- *Fails when* the handoff repeats work: at matched steps, input tokens rose 5.0% to 23.3% in three of four setups, and delegation was cheaper on only 61 to 70 of 100 tasks [34].
- *Fails when* advice is ignored: 58% of the Gemini setup's failures [36].
- The advisor comparison is not clean: thinking mode and prompt differed between arms [35].
- *Architect and editor split:* on Aider's 2024 editing benchmark, o1-preview with o1-mini scored 85.0% against 79.7% alone, with no cost given [37].

## Results table

| Step | Technique | Measured gain | Cost multiple | Evidence | Main failure |
|---|---|---|---|---|---|
| Search | Parallel tool calls | File F1 72.5 to 82.7; time −60% [2] | 0.4x tokens† | Medium: 1 preprint, localization only | Redundant calls |
| Search | Small explorer subagent | +2.5 to +3.0 points (GPT-5.4) [1] | 0.76x dollars† (Multilingual) | Medium: 1 preprint | Weak or broad explorer |
| Search | Parallel search subagents | Not found for code | Not found for code | None | Duplicated searches |
| Plan | Varied plans | 60.6% to 77.0% pass@200 [5] | Not reported | Low for repository work | No selector tested |
| Plan | Debate | +2.6 points; +4.2 vs no debate [6] | Not found | Low: 1 preprint | Often no better than self-consistency |
| Plan | Trained critic | +14.4% to +16.0% resolved rate, points or relative unclear [8] | Not found | Medium: 1 peer-reviewed paper | Needs training |
| Plan | Drafts plus judge | Not found | Not found | None | Unknown |
| Build | Best-of-N, tests plus verifier | +16.6 points at N=26† [9] | About 26x editing runs† | Medium-high: 3 preprints agree | Weak selector |
| Build | Split writers, managed | +3.7 to +26.3 points† [13] | 1.7x to 4.3x† | Medium: 1 preprint | Conflicts, too many writers |
| Build | Two cooperating peers | About −50% [14] | Not found | Medium: 1 preprint | Coordination |
| Build | Separate test writer | 71.3% to 79.9% [15] | Not isolated | Low: old, function-level | Biased or wrong tests |
| Review | Merged passes | F1 15.3 to 21.9 at N=10 [17] | About 10x review passes†, plus the merge | Medium: 1 study | Low precision |
| Review | Specialist lenses | Recall +8.7, precision −10 points [18] | 2.4x | Low: vendor | More false findings |
| Review | Validator | Precision 23% to 53%, recall 92% to 79% [22] | Not found | Low: neighbouring task | Drops true findings |
| Debug | Parallel analysts | Top-3 file 8 to 10 of 12 [24] | 8.5x | Low: 12 cases | Lone correct view demoted |
| Debug | Hypotheses with experiments | Not found | Not found | None | Unknown |
| Verify | Generated tests as gate | 19.71% of passing patches rejected [28] | Not found | Medium-high: 2 studies | Weak or wrong tests |
| Verify | Fresh context | +1.5 F1†, not significant [29] | 1 extra session | Low: 1 author | Little gain on its own |
| Verify | Cross-model second review | 42.7% to 56.7% caught [30] | 2 reviews in both arms | Low: 1 author | Diversity mixed with strength |
| Verify | Judge panel | None over best judge [32] | 9 judges | Medium, not code | Correlated errors |
| Tiering | Cheap read-only workers | −2 to +1 points [34] | 0.86x to 0.87x† | Medium: 1 preprint | Repeated reading |
| Tiering | Cheap executor, strong advisor | +30 points vs cheap alone, −14 vs strong† [36] | 0.48x of strong† | Low-medium: 50 tasks | Advice ignored |

## Where sources disagree

- **Parallel writers.** CAID gains and CooperBench loses [13][14]. The setups differ: a manager with isolated worktrees, against two peers building two features.
- **Judge panels.** The nine-judge study finds no gain over the best judge, while PoLL finds one over a single large judge [32][33]. I lean to the former for current models, because it is newer and tests frontier judges.
- **Test writing.** AgentCoder finds independent tests better; the 2026 study finds test quantity barely matters [15][16]. They ask different questions.

## Confidence and gaps

- Best-of-N helps, and the selector limits it: **medium-high**, three independent studies.
- Parallel tool calls make search cheaper: **medium**, one study and one vendor.
- Debugging and planning conclusions: **low**.
- **Not found:** parallel search subagents on code; plan drafts plus a judge; a validator ablation on pull-request review; hypotheses each with an experiment; a repository-level test of separate test writers; duplicate rates between reviewers; error correlation measured on code.
- **Not checked:** Trae Agent, DeepSWE, the SWE-Gym verifier, WarpGrep, LLMCompiler, AutoSD, Cloudflare's review post.
- **Single-source claims:** every row of the results table except best-of-N and generated tests.
- **Reading limits:** many figures come from tables read through a page-extraction tool, and some papers were read only as abstracts [5][7][8][12][23][27][28][29][30][31][32][33]. A second pass re-checked the main figures of 12 sources [1][2][8][9][13][17][22][24][30][32][34][36]; the other 25 were read once. Check a figure in the source before relying on it.
- **Publication status:** I marked a paper "peer reviewed" only when the source or its venue page showed it; some preprints may since have been published.

## Rerun inputs

- Question: Which specific parallel techniques measurably improve software-engineering agents, step by step, and what do they cost? As of December 2026.
- Date: 31 December 2026.
- Queries: 25 searches, listed at the end of each file in `findings/`.
- Budget: $3 task limit; 4 research workers, 1 gap round with 1 worker, 1 targeted citation check of 12 sources.

## Sources

| # | Source | Date | Status |
|---|---|---|---|
| 1 | [FastContext](https://arxiv.org/html/2606.14066v3) | Jun 2026 | Preprint |
| 2 | [FuseSearch](https://arxiv.org/html/2601.19568) | Jun 2026 (v2) | Preprint |
| 3 | [Cognition, SWE-grep](https://cognition.com/blog/swe-grep) | 16 Oct 2025 | Vendor claim |
| 4 | [Anthropic, multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) | 13 Jun 2025 | Vendor claim |
| 5 | [PlanSearch](https://arxiv.org/abs/2409.03733) | Oct 2024 (v2) | Preprint; ICLR 2025 listing seen in search only |
| 6 | [SWE-Debate](https://arxiv.org/html/2507.23348) | Jul 2025 | Preprint |
| 7 | [Stop Overvaluing Multi-Agent Debate](https://arxiv.org/abs/2502.08788) | Jun 2025 (v3) | Preprint |
| 8 | [Planning critic](https://aclanthology.org/2026.emnlp-main.2478/) | Oct 2026 | Peer reviewed (EMNLP 2026) |
| 9 | [R2E-Gym](https://arxiv.org/html/2504.07164) | Apr 2025 | Preprint |
| 10 | [CodeMonkeys](https://arxiv.org/html/2501.14723v1) | Jan 2025 | Preprint |
| 11 | [S*](https://arxiv.org/html/2502.14382) | Feb 2025 | Preprint |
| 12 | [DEI](https://arxiv.org/abs/2408.07060) | Aug 2024 | Preprint |
| 13 | [CAID](https://arxiv.org/html/2603.21489v1) | Mar 2026 | Preprint |
| 14 | [CooperBench](https://arxiv.org/html/2601.13295) | Jan 2026 | Preprint; ICLR 2026 listing seen in search only |
| 15 | [AgentCoder](https://arxiv.org/html/2312.13010v3) | May 2024 (v3) | Preprint |
| 16 | [Agent-written tests](https://arxiv.org/html/2602.07900v2) | Apr 2026 (v2), Nov 2026 (v3) | Preprint |
| 17 | [SWR-Bench](https://arxiv.org/html/2509.01494) | Sep 2025 | Preprint; FSE 2026 listing seen in search only |
| 18 | [Kodus benchmark](https://kodus.io/en/best-llms-for-code-review/) | 21 Dec 2026 | Vendor claim |
| 19 | [Cursor, Bugbot](https://cursor.com/blog/building-bugbot) | 15 Jan 2026 | Vendor claim |
| 20 | [Anthropic, Code Review](https://claude.com/blog/code-review) | 9 Mar 2026 | Vendor claim |
| 21 | [OpenCodeReview](https://arxiv.org/html/2608.09290) | Aug 2026 (v2) | Preprint by a tool's authors |
| 22 | [Heimdallr](https://arxiv.org/html/2601.17833) | Jan 2026 | Preprint |
| 23 | [QASecClaw](https://arxiv.org/abs/2605.01885) | May 2026 | Preprint |
| 24 | [Parallel incident analysts](https://arxiv.org/html/2611.23294) | Nov 2026 | Preprint |
| 25 | [LATS-RCA](https://arxiv.org/html/2605.03505v2) | Jun 2026 (v2) | Preprint |
| 26 | [AutoFL](https://arxiv.org/html/2308.05487v3) | Jul 2024 (v3) | Preprint; venue not confirmed |
| 27 | [UTBoost](https://arxiv.org/abs/2506.09289) | Jun 2025 | Peer reviewed (ACL 2025) |
| 28 | [SWE-ABS](https://arxiv.org/abs/2603.00520) | Feb 2026 | Preprint |
| 29 | [Fresh-session review](https://arxiv.org/abs/2603.12123) | Oct 2026 (v2) | Preprint, one author |
| 30 | [Cross-model review](https://arxiv.org/abs/2610.01471) | Oct 2026 (v2) | Preprint, one author |
| 31 | [Correlated Errors in LLMs](https://arxiv.org/abs/2506.07962) | Jun 2025 | Peer reviewed (ICML 2025) |
| 32 | [Nine judges](https://arxiv.org/abs/2605.29800) | Dec 2026 (v2) | Preprint; short version at a NeurIPS 2026 workshop |
| 33 | [PoLL](https://arxiv.org/abs/2404.18796) | May 2024 (v2) | Preprint |
| 34 | [Delegation to small workers](https://arxiv.org/html/2612.02273v1) | 1 Dec 2026 | Preprint |
| 35 | [Anthropic, advisor strategy](https://claude.com/blog/the-advisor-strategy) | 9 Apr 2026 | Vendor claim |
| 36 | [ARIA](https://arxiv.org/html/2610.13870v1) | Oct 2026 | Preprint |
| 37 | [Aider, architect mode](https://aider.chat/2024/09/26/architect.html) | 26 Sep 2024 | Vendor claim |
