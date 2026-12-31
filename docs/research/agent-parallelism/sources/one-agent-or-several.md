# When does splitting work across several LLM agents beat one strong agent, and at what cost?

As of 31 December 2026. For engineers deciding whether specialist agents should fan out into many small parallel subtasks, and who will benchmark it themselves.

Each `[n]` points to the source list at the end, which gives URL, date and status (peer reviewed, preprint or vendor claim).

## Summary

In most of the matched-budget studies found, one strong agent equals or beats a team on most benchmarks [1][2][4]. The clearest measured wins for splitting are on work that divides into independent parts (+80.8% on a financial-reasoning benchmark [1]) and on work where each agent holds facts the others lack [9]. The clearest losses are on sequential planning (-39% to -70% [1]) and on several agents changing the same code (30% lower success on average [15]). In the best controlled test of 2026 models, a team's gain in open-ended search at a 4x budget was +15.8 points on the weakest model and statistically indistinguishable from zero on the two newest [2]. On very small subtasks, the one striking success (over a million steps with no errors) was given the strategy in advance and voted on each step [18]. The few worker-count sweeps on coupled work peak at 2 to 4 workers [19][20], while independent wide search still improved at 10 with a model trained for it [21]. Most of this evidence is unreviewed preprints.

## 1. Controlled comparisons

### The Google/MIT "scaling agent systems" study

This preprint compares one agent with four team designs across 260 configurations, six benchmarks and three model families. It matches total reasoning tokens, at a mean of 4,800 per trial [1]. The current version (v3, 8 April 2026) replaces widely quoted earlier figures: version 1 and Google's January 2026 blog report 180 configurations and four benchmarks [1][3].

Change in performance against a single agent, v3 [1]:

| Benchmark | Independent | Centralized | Decentralized | Hybrid |
|---|---|---|---|---|
| Finance Agent | not captured | +80.8% | +74.5% | +73.1% |
| BrowseComp-Plus (web research) | -35% | +0.2% | +9.2% | not captured |
| WorkBench (office tools) | not captured | -1.2% | +5.6% | -1.2% |
| SWE-bench Verified (code fixes) | -14.9% | -3.1% | -5.4% | -2.1% |
| Terminal-Bench | +1.7% | -19.2% | not captured | not captured |
| PlanCraft (sequential planning) | -70.0% | -50.3% | -41.5% | -39.1% |

These are relative changes, not percentage points. The two coding benchmarks used only 20 instances each [1]. The strongest of the nine models in the main experiment were GPT-5, Gemini 2.5 Pro and Claude Sonnet 4.5 [1].

### Other controlled studies from 2026

Budgets are matched only where the table says so. Luyten et al. report cost next to quality, and match budgets in the search test shown in section 5.

| Study and setup | Quality | Cost or tokens | Time |
|---|---|---|---|
| Luyten et al., Dec 2026, preprint [2]. SWE-bench Lite, Claude Sonnet 4.6 | Single 66.2%, team (HyperAgent) 60.0% | $0.87 vs $1.29 per instance | not captured |
| Same [2]. WideSearch, Claude Sonnet 5 | Single 49.5, team 43.9 (row F1) | $3.14 vs $8.94 per task | not captured |
| Same [2]. All benchmarks, Sonnet 5 and Gemini 3.8 Flash | "SAS match or beat every MAS" (one exception below) | Single up to 3x cheaper | Single up to 3x lower median latency |
| Tran and Kiela, Apr 2026, preprint [4]. FRAMES, 1,000 thinking tokens | Single vs sequential team: 0.252 vs 0.225 (Qwen3-30B), 0.680 vs 0.670 (Gemini 2.5 Pro) | Matched thinking tokens | not reported |
| Fu et al., Oct 2026, preprint [5]. GPT-4.1, ten benchmarks | One of six team workflows beat the single agent (79.70% vs 76.65%); the others trailed by 1.71 to 8.76 points | Reported, not matched: ChatEval used 4.34x the tokens | not captured |
| Yuan et al., Sep 2026, preprint testing its own method [6]. DeepSeek-V4-Pro | Team ahead on AgentIF-OneDay (71.80 vs 53.57), behind by 1.2 on Terminal Bench 2.1 | Similar totals, not formally matched | not reported |

Two results complicate the case for one agent. In Luyten et al., the selected team beat the selected single agent by 8.8 points (95% interval 5.2 to 12.5) on AutomationBench with Gemini 3.8 Flash. The selected single agent there also scored below its own starting version (47.2 vs 48.5) [2]. In budget tests, the team's 90th-percentile latency was 0.68 to 0.88 times the single agent's, because its researchers query documents concurrently [2]. So a team can be slower at the median and still faster in the slow tail.

### Vendor evidence

Anthropic reported in June 2025 that Claude Opus 4 leading Sonnet 4 subagents beat single-agent Opus 4 by 90.2% on an internal research evaluation, and that parallelisation cut research time by up to 90% for complex queries [7]. Teams used about 15x the tokens of a chat, against about 4x for a single agent. Token usage alone explained 80% of performance variance on BrowseComp [7]. The post does not present the 90.2% as an equal-budget result, so it cannot separate splitting from spending more. In January 2026 Anthropic put teams at 3 to 10x the tokens of a single agent for equivalent tasks [8]. The 15x and 3 to 10x figures use different baselines and do not conflict.

## 2. Which task properties predict gain or loss

**Decomposability and sequential dependency.** This shows the largest contrast in the data. In the Google/MIT study every team design gained on decomposable financial reasoning (+57% to +80.8%), and every team design lost on sequential planning (-39% to -70%) [1]. Each side of the contrast is one benchmark.

**Single-agent baseline.** In v3, tasks where one agent already exceeds about 45% accuracy tend to get negative returns from more agents (β = -0.236, p = 0.004) [1]. It is a tendency, not a rule. On Terminal-Bench the single-agent mean was 0.344, below the threshold, and centralized teams still lost 19.2% [1].

**Tool count.** More tools make coordination less efficient (β = -0.096, p = 0.002); the paper calls this a "consistent directional pattern" [1].

**How well this predicts.** The regression explains 37 to 41% of variance (R² = 0.373 or 0.413 depending on the capability index) [1]. The paper reports picking the best design for 87% of held-out configurations [1].

**Shared or split information.** When facts were split across four agents, passing facts on scored 0.959, which was 0.310 above repeated attempts at an equal token budget. When all agents had the same information, no group method beat a compute-matched vote [9] (November 2026, preprint).

**Writing to shared work.** CooperBench (January 2026, preprint) gives two coding agents one feature each and merges the patches. They succeed 30% less often on average than one agent doing both, and GPT-5 and Claude Sonnet 4.5 reach only 25% as a pair [15]. Messaging reduced merge conflicts but did not significantly raise success, while using up to 20% of steps [15]. No study was found that compares reading and writing under one setup.

**Context size.** Splitting can help when input overloads one context. Recursive Language Models, where a model calls itself on pieces of the input, raised GPT-5 from 44.0 to 56.0 on the long-context OOLONG test. Mean cost rose from $0.14 to $0.43, although the median run was cheaper than the base model's [10]. An independent single-author reproduction found the opposite for Kimi K2 on OOLONG: the base model scored 86.6%, above its recursive version [11]. A small model of this trade-off, from October 2026, sets the cost of long context against the cost of handing work over. On one ledger task it predicted that splitting wins from about depth 10, and it did at depths 20, 50 and 100 [12].

**Agent behaviour.** Across seven models and 1,514 data-analysis tasks, splitting helped models that answer before inspecting the data. It cost about 5 percentage points for models that already investigate well (October 2026, preprint) [13].

## 3. Granularity: how small, how many

**Very small subtasks: MAKER.** This November 2025 preprint from Cognizant solved a 20-disk Towers of Hanoi task of over one million steps with zero errors, using gpt-4.1-mini [18]. The conditions matter more than the headline:

- Each agent made one move, and an answer was accepted once it led the alternatives by three votes [18].
- Over-long or malformed answers were thrown away. Error rates rose sharply beyond about 700 response tokens [18].
- The model's per-step error rate was already low, at 0.22% [18].
- The full strategy was in every prompt, and the split was defined in advance. The test measures execution, not planning [18].
- Projected cost was $3.5K with gpt-4.1-mini and $41.9K with gpt-4.1-nano, whose per-step error rate was 35.7%. A cheaper model was not cheaper overall [18].

MAKER's theory says cost grows exponentially with the number of steps given to each agent, assuming independent errors [18]. The authors leave correlated errors open. No independent replication or result on real work was found. The steps depend on one another, so MAKER is evidence for tiny checked steps, not for parallel fan-out.

**Number of workers.**

| Source | Setup | Result by worker count | Cost and time |
|---|---|---|---|
| VAT pilot, Aug 2026, preprint [19] | 40 synthetic cases, 5 repeats | Accuracy 0.720, 0.830, 0.830, 0.770 at 1, 2, 3, 5 workers; single agent 0.755 | Tokens 11,899 single vs 15,845 at 5; median latency 11.8 s vs 18.4 s |
| CAID, 2026, preprint [20] | Code library building, Claude Sonnet 4.5 | Rises from 2 to 4 engineers, falls at 8; at 4, 59.1 vs 53.1 single | Cost 8.1 vs 1.9; runtime 1,583 s vs 693 s |
| WideSeek-R1, Feb 2026, preprint [21] | Wide web search, trained 4B model | Still improving at 10 subagents: 40% item F1 vs 28.1% single | not captured |
| Same, untrained base model [21] | Same | Declines when subagents reach 10 | not captured |
| Google/MIT v3 [1] | Fixed reasoning budget | Per-agent reasoning degrades beyond 3 to 4 agents | See section 4 |

The VAT author says the peak is not statistically established at pilot scale [19]. In CAID, more agents gave better quality but took longer, not less time. Its authors blame overly fine delegation for integration overhead and conflict-resolution cost [20].

**Speed.** Kimi reports that its K2.5 agent swarm needs 3 to 4.5x less time to reach a target WideSearch score (February 2026, vendor claim) [22]. SquidAgent reports a 2.6x mean speedup over Claude Code on nine tasks of its own (October 2026, preprint), and warns that parallel work can be counterproductive when agents must re-explore and align [23].

**What is missing.** No study found isolates the best subtask size, in tokens, files or minutes, on a large real-world agent benchmark.

## 4. Topology

**Coordination overhead and errors, Google/MIT v3 [1]:**

| Design | Overhead | Turns | Trace-level error amplification | Success rate |
|---|---|---|---|---|
| Single agent | 0% | 7.2 | 1.0x | 0.466 |
| Independent (no communication) | 58% | 11.4 | 17.2x | 0.370 |
| Decentralized (peer to peer) | 263% | 26.1 | 7.8x | 0.477 |
| Centralized (orchestrator) | 285% | 27.7 | 4.4x | 0.463 |
| Hybrid | 515% | 44.3 | 5.1x | 0.452 |

The 17.2x figure needs care. It is measured on execution traces, and the paper puts amplification of final task failure at only about 1.1 to 1.3x [1]. Overhead values are constants applied uniformly across all benchmarks [1], so they are averages and not predictions for a given task.

**Nested agents (worker spawns worker).** Results conflict and depend on model and task:

- With GPT-5 on OOLONG-Pairs, scores rose with recursion depth: 58.0, 65.5 and 76.0 at depths 1, 2 and 3. On CodeQA, depth 3 (58.0) was below depth 2 (66.0) [10].
- In the reproduction, DeepSeek v3.2 on OOLONG fell from 42.1% to 33.7% between depths 1 and 2. On a second test, time per query rose from 3.6 s with no recursion to 89.3 s and 344.5 s [11].
- A September 2026 preprint, partly modelled from research traces of one system, estimates that two tiers keep 53.6% of the findings a flat agent keeps, and three tiers 28.7%. Two tiers return more findings per token only above about 403 findings [14].

**How errors spread.** One 2026 preprint injected errors into six frameworks, and in five every agent ended up infected. In hub-and-spoke frameworks, an error at the hub reached 100% of agents, against 9.7% to 15.9% from a leaf [16]. AgentCollabBench (May 2026, preprint, 900 tasks) associates topology with 7 to 40% of the variance in whether information survives several hops. It traces this to agents that merge competing inputs and drop constraints [17]. A May 2025 preprint finds moderately sparse communication typically works best [24].

**How teams fail.** MAST (NeurIPS 2025 spotlight, peer reviewed) annotated 1,642 traces from seven frameworks and reports failure rates of 41% to 86.7% [25]. Its most common failure modes are step repetition (15.7%), reasoning that does not match the action taken (13.2%), not knowing when to stop (12.4%) and disobeying the task specification (11.8%) [25]. MAST has no single-agent control, and its frameworks ran on different tasks and models. It describes how teams fail, not whether they fail more than one agent.

No controlled same-model comparison of central, nested and peer-to-peer designs together was found.

## 5. Has the picture changed with stronger 2026 models?

For open-ended search, probably yes: the advantage shrinks. Luyten et al. give one agent and a team the same 4x budget on BrowseComp-Plus [2]:

| Model | One agent continuing | Team | Difference (95% interval) |
|---|---|---|---|
| Qwen3-235B | 21.7 | 37.5 | +15.8 (7.5 to 24.2) |
| Claude Sonnet 4.6 | 77.2 | 82.6 | +5.4 (1.9 to 9.0) |
| Claude Sonnet 5 | 85.3 | 87.0 | +1.6 (-1.6 to 4.9) |
| Gemini 3.8 Flash | 90.5 | 90.2 | -0.3 (-2.2 to 1.6) |

The newer models also score near the top of the scale, which leaves less room for any gain; this is our reading, not the paper's.

Other work points the same way. A May 2025 preprint found team benefits diminish as models improve [26]. A paper accepted at AAMAS 2027 varied the reasoning effort of GPT-5-nano. From medium effort upwards, no tested structure reliably beat voting on mathematics or question answering [27].

Two things have not clearly changed. Coordination on shared code was still poor for the leading models CooperBench tested, whose gap to solo work reached 50% [15]; no rerun on late-2026 models was found. The Google/MIT study finds a positive linear effect of model intelligence on performance overall (β = 0.126) [1], but that does not show that teams gain more than single agents.

## Contrarian views

- **Teams can win at equal compute.** A peer-reviewed ACL 2026 student workshop paper found debate beat repeated sampling of one model by 1.3 points, and mixture-of-agents by 2.7, on MMLU-Pro and BBH [28]. These methods repeat a whole question and do not split it.
- **Separate contexts can help even a new model.** Luyten et al.'s parallel-research team beat the same workflow run in one context by 7.0 points on BrowseComp-Plus with Claude Sonnet 5 [2].
- **Cost matters less if time or coverage is the goal.** Anthropic argues that teams suit valuable tasks with heavy parallelisation [7].

## Where sources disagree

- **Does splitting help web research?** Anthropic (+90.2% [7]) and Kimi (78.4% vs 60.6% on BrowseComp [22]) say strongly yes. Luyten et al. find little or no gain on the newest models at matched budget [2]. We lean to Luyten et al., because the vendor figures are not presented as budget-matched.
- **Are smaller subtasks better?** MAKER's theory says the smallest is cheapest [18]; the VAT and CAID sweeps show returns falling with more workers [19][20]. They test different things: fully specified checkable steps against partial results that must be merged.
- **Does peer to peer beat an orchestrator?** In the Google/MIT study it does on web research (+9.2% vs +0.2%), while the orchestrator does on finance (+80.8% vs +74.5%) [1].
- **Does nesting deeper help?** Yes for GPT-5 on some tests [10], no in the reproduction with other models [11].

## Confidence and gaps

- One agent usually matches or beats a team at equal budget: **medium**. About three studies match budgets [1][2][4]; they agree in direction, but all are preprints.
- Independent parts favour splitting and sequential work does not: **medium-high** for direction, **low** for the size of the effect. The +80.8% comes from one benchmark.
- Stronger models shrink the advantage: **medium** for search, **low** elsewhere. The trend mixes model families.
- Returns falling after 2 to 4 workers on coupled work: **low to medium**. One sweep is a small pilot.
- Single-source claims: the 45% threshold, the tool-count effect, the error-amplification factors, the 403-finding crossover and all MAKER results.
- Not found: an optimum subtask size on real work; reading compared with writing under one setup; a same-model comparison of all three topologies; token use for wide swarms; replication of MAKER; any test of a sequential specialist pipeline whose specialists fan out internally.
- Long papers were read in part, and some table values come from automated extraction. Spot-check a number before building on it.
- A separate checker reviewed the report, except for sources 12, 13, 17, 24, 26 and 27, where the author read only the abstracts. Six passages were reworded after that review. The author checked their numbers against the source pages or findings, but they had no second independent check, because the budget ran out.

## Task property -> fan out or not -> strength of evidence

This summarises what the studies measured. It is not a design recommendation.

| Task property | Did fanning out help? | Strength of evidence |
|---|---|---|
| Independent, decomposable parts | Yes (+57% to +81% on Finance Agent [1]) | Medium: large effect, one controlled benchmark, preprint |
| Wide search over many independent items | Mixed: faster [22] and better with a trained model [21]; no gain for Sonnet 5 at matched budget [2] | Medium: sources conflict |
| Facts split across agents | Yes (+0.310 [9]) | Low to medium: one preprint |
| Input too large for one context | Sometimes [10][12]; not in one reproduction [11] | Low to medium: conflicting |
| Strict sequential dependency | No (-39% to -70% [1]) | Medium: large effect, one benchmark |
| Several agents writing the same code | No (30% lower success [15]; -2% to -15% on SWE-bench Verified [1]); CAID gained 6 points at about 4x cost [20] | Medium: three setups, one exception, and SWE-bench Verified used 20 instances |
| Single agent already above about 45% | Usually no [1] | Low to medium: one regression, with exceptions |
| Many tools | Less efficient [1] | Low to medium: one study |
| Tiny, fully specified, checkable steps | Tiny steps yes, with voting [18]; parallel fan-out untested | Low: one puzzle, strategy given |
| Tiny steps whose results must be merged | Returns fall after about 2 to 4 workers [19][20] | Low to medium: a pilot and one sweep |
| Strong 2026 model, open-ended search | Little or no gain at matched budget [2] | Medium: one careful preprint, others agree in direction |
| Need for lower elapsed time | Mixed: up to 4.5x faster on wide search [22]; slower on code [20] and at the median [2] | Low to medium: gains are mostly self-reported |
| Nested workers | Depends on model and task [10][11][14] | Low: conflicting preprints |

## Rerun inputs

- Question: When does splitting work across several LLM agents beat one strong agent, and at what cost? We need the measured evidence, as of December 2026.
- Date: 31 December 2026.
- Queries: single vs multi-agent equal token budget 2026; stronger models shrink multi-agent advantage; MAKER critique 2026; decomposition granularity 2026; parallel subagents speedup and diminishing returns; CooperBench; recursion depth; topology and error cascades; nested vs flat orchestration. Full list in `findings/`.
- Budget: $2.40; four workers, one round, plus direct checks on arXiv by the lead.

## Sources

1. Kim et al., Towards a Science of Scaling Agent Systems, v3, 8 Apr 2026 (v1 9 Dec 2025). Preprint. https://arxiv.org/html/2512.08296v3
2. Luyten et al., What Do Additional Agents Buy?, Dec 2026. Preprint. https://arxiv.org/html/2612.28759
3. Google Research blog, 28 Jan 2026. Vendor. https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/
4. Tran and Kiela, v2, 11 Apr 2026. Preprint. https://arxiv.org/html/2604.02460
5. Fu et al., Do More Agents Help?, v2, 9 Oct 2026. Preprint. https://arxiv.org/abs/2606.05670
6. Yuan et al. (SAIGE), v2, 18 Sep 2026. Preprint. https://arxiv.org/html/2609.19759v2
7. Anthropic, How we built our multi-agent research system, 13 Jun 2025. Vendor claim. https://www.anthropic.com/engineering/multi-agent-research-system
8. Anthropic, Building multi-agent systems, 23 Jan 2026. Vendor claim. https://claude.com/blog/building-multi-agent-systems-when-and-how-to-use-them
9. Recursive Collective Intelligence, 24 Nov 2026. Preprint. https://arxiv.org/html/2611.32606
10. Recursive Language Models, v3, May 2026. Preprint. https://arxiv.org/html/2512.24601
11. Reproduction of Recursive Language Models, Mar 2026. Preprint. https://arxiv.org/html/2603.02615v1
12. Attention Tax, Handoff Tax, 5 Oct 2026. Preprint. https://arxiv.org/abs/2610.06069
13. Same Context, Different Agents, 14 Oct 2026. Preprint. https://arxiv.org/abs/2610.20959
14. Decomposition Buys Integrity, Not Yield, Sep 2026. Preprint. https://arxiv.org/html/2609.17464
15. CooperBench, Jan 2026. Preprint (an ICLR 2026 listing appeared in search and was not confirmed). https://arxiv.org/html/2601.13295
16. From Spark to Fire, v2, May 2026. Preprint. https://arxiv.org/html/2603.04474v2
17. AgentCollabBench, 9 May 2026. Preprint. https://arxiv.org/abs/2605.08647
18. Meyerson et al. (MAKER), Solving a Million-Step LLM Task with Zero Errors, 12 Nov 2025. Preprint. https://arxiv.org/html/2511.09030v1
19. VAT determination worker sweep, 24 Aug 2026. Preprint. https://arxiv.org/html/2608.23395
20. CAID, v2, 2026. Preprint. https://arxiv.org/html/2603.21489
21. WideSeek-R1, Feb 2026. Preprint. https://arxiv.org/html/2602.04634v1
22. Kimi K2.5, Feb 2026. Vendor claim (preprint). https://arxiv.org/html/2602.02276
23. SquidAgent, Oct 2026. Preprint, own benchmark. https://arxiv.org/html/2610.08647
24. Information propagation and communication topologies, 29 May 2025. Preprint. https://arxiv.org/abs/2505.23352
25. MAST, Why Do Multi-Agent LLM Systems Fail?, v3, Oct 2025. Peer reviewed, NeurIPS 2025 (https://neurips.cc/virtual/2025/poster/121528). https://arxiv.org/html/2503.13657
26. Single-agent or Multi-agent Systems? Why Not Both?, 23 May 2025. Preprint. https://arxiv.org/abs/2505.18286
27. Once the Model Reasons, Multi-Agent Structure Adds Little over Majority Voting, 30 Dec 2026. Extended version of a paper accepted at AAMAS 2027. https://arxiv.org/abs/2612.47592
28. Wunderlich et al., ACL 2026 Student Research Workshop, Jul 2026. Peer reviewed (workshop). https://aclanthology.org/2026.acl-srw.1/
