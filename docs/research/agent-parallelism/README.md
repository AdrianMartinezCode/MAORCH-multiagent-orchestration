# Should our agents fan out? Findings and ways of working

Research on 2026-12-31. Question: would our agents do better work, or the same work faster, if they split it into small parallel tasks? This page describes the agents as they were before the benchmark. The full benchmark is designed in [benchmark.md](benchmark.md) but was not run, because of its cost; two small runs were: [pilot.md](pilot.md) and [step 1](step-1.md). Step 1 led to [ADR 0209](../../decisions/0209-reviewer-works-alone.md): the `reviewer` works without helpers, and a risky change gets two reviews. The other proposals here are not decided.

Sources, each a cited report by the `researcher` agent:

- [One agent or several](sources/one-agent-or-several.md): controlled comparisons.
- [Vendor practice](sources/vendor-practice.md): Claude Code, Codex, Cursor, Cognition and others, with the current Claude Code limits.
- [Techniques by step](sources/techniques-by-step.md): search, plan, build, review, debug, verify.
- [Benchmark method](sources/benchmark-method.md): design, statistics, token prices. Its task hit its budget at the end, after the citation check; four corrected sentences were not checked again.

Most of the papers are preprints, and most vendor figures are self-reported.

## Answer

1. **Splitting everything into very small tasks is mostly waste.** At matched budgets one strong agent usually equals or beats a team, and the advantage of teams shrinks on newer models. The one striking result with tiny steps had the whole strategy written in advance and voted on every step.
2. **Some fan-out does pay:** independent, read-only work (searching, reviewing through different lenses), and several attempts at one hard problem when tests can pick the winner.
3. **Several agents writing the same change is the worst case.** Pairs of agents succeeded 30% less often than one agent. Writers work in parallel only on parts that can be checked separately, each in its own worktree.
4. **Our time goes elsewhere.** Builders spend about 55% of their time waiting on tests, lint and installs. More agents do not shorten that.
5. **Our agents read one file at a time.** Making independent reads in one round is the best-measured speed-up found, and it needs no new agents.

## What our own data says

From the live database, 2026-12-08 to 2026-12-31, eval runs left out: 1,924 tasks. Costs are at API prices.

### Where the time goes

Share of time between a tool call and the next event, for tasks whose events and stored steps line up. It includes the model's thinking after the call.

| Agent | Checks (tests, lint, install) | Reading | Editing | Tasks measured |
| --- | --- | --- | --- | --- |
| builder | 55% | 27% | 12% | 664 |
| reviewer | 47% | 46% | 0% | 268 |
| debugger | 46% | 25% | 8% | 29 |
| verifier | 80% | 15% | 0% | 23 |
| architect | 0% | 72% | 12% | 106 |
| scout | 3% | 95% | 0% | 23 |

A builder task runs tests 5.7 times on average, and the reviewer then runs them 1.8 times more on the same branch.

### Reads are almost serial

| Agent | Reads per round | Read rounds in a row | Time in read stretches |
| --- | --- | --- | --- |
| architect | 1.11 | 14.2 | 53% |
| reviewer | 1.18 | 5.7 | 37% |
| debugger | 1.12 | 4.0 | 14% |
| builder | 1.27 | 3.5 | 12% |
| scout | 1.48 | 13.2 | 96% |

A study of parallel tool calls in one agent cut search time by 60% and tokens to 0.4x while finding more of the right files (Haiku 4.5, file finding only). If that carried over to our read stretches, which is an assumption, the architect would be about 30% faster, the reviewer about 20% and the builder about 7%.

### The subagents we already have

Six core agents have subagents. From 1,282 stored transcripts, priced at today's rates:

| Subagent | Runs | Start-up tokens (median) | Start-up share of cost | Median cost |
| --- | --- | --- | --- | --- |
| `bug-hunter` | 427 | 7,400 | 15% | $0.14 |
| `test-writer` | 444 | 5,100 | 6% | $0.25 |
| `finding-validator` | 262 | 4,600 | 17% | $0.07 |
| `research-worker` | 72 | 4,600 | 12% | $0.11 |

- **Start-up cost is not the problem.** Repeated reading is: in review sessions 37% of file opens repeat a file another worker of the same review opened (researcher 46%, builder 20%).
- **The reviewer still does most of the work.** Its own Opus run is 69% of the cost, and its helpers are 31%.
- **`test-writer` is not parallel.** The builder waits for it. It is 26% of the cost of those sessions, and we have never measured what it buys.
- **`code-explorer` is almost unused:** 1 of 24 scout tasks started one. The median scout task takes a minute and costs $0.26, so there is little to split.
- **`debugger`, `architect`, `verifier`, `planner` and `bug-crawler` have no subagents.**

### The workflows are serial

- In 133 of 163 runs led by `lead`, no two subtasks were ever open at once. A run has 5.9 subtasks and takes 42 minutes (median). Builder tasks take 55% of the elapsed time, reviewer tasks 14%, and waiting for a person 15%.
- `bug-hunt` is the exception: up to three crawlers at once, in both runs so far.
- Server limits are rarely the brake. Four turns ran at once for 3% of busy time, and one alone for 52%. The four-open-tasks limit did refuse outside sessions 63 times.
- **139 of 823 builder tasks (17%) hit the 15-minute turn limit, and 37 failed for it.** These tasks are too big or run tests too widely. That is a case for smaller slices, not for more agents on one slice.

## Who should decide to fan out?

| Place | Good for | Weak point | Here today |
| --- | --- | --- | --- |
| The agent itself, with its own subagents | Read-only side work inside one step | Repeated reading; only a summary comes back | reviewer, researcher, scout, builder, ux-evaluator, onboard-researcher |
| The lead, with several tasks | Parts with separate files and separate checks | The lead must split well; results pass through it | `bug-hunt`; allowed but hardly used in `dev-change` |
| Code, with a fixed loop | The same operation over many items | No judgement about what to split | nothing |

Vendors support all three. No study was found that compares them. Claude Code lets subagents start subagents up to three layers deep; one estimate has two layers keeping about half the findings a flat agent keeps. One layer is enough for us.

## Ways of working

| | Way | Expected effect | Cost | Evidence | Verdict |
| --- | --- | --- | --- | --- | --- |
| A | **Stronger single agent:** independent reads in one round, only the touched tests while building, one full check per commit whose result is passed on | Faster, cheaper | Lower | Medium, plus our own data | Do first |
| B | **Read-only helpers inside a step:** explorers for the architect, review lenses sized to the diff | Better recall in review; cleaner context | 1.5x to 2.5x for the step | Medium to low | Test |
| C | **Lead splits the build** into parts with separate files, two or three builders, then one merge and one review | Faster only if parts are independent; fewer timeouts | 1.7x to 4.3x in the one study | Mixed | Test, on wide changes only |
| D | **Several attempts, tests choose** (two or three builders, same spec) | More hard tasks solved | About one build per attempt | Best of all build techniques | Later, on request for hard changes |
| E | **Coded sweep** over many like items (migrations, audits) | Scale without filling the lead's context | Per item | Vendor accounts | When such a job appears |
| F | **Free swarm:** agents create agents, or work as peers on shared code | Worse results, more overhead | 3x to 10x tokens | Medium, against | No |

## What would change, by agent

| Agent | Proposal | Why |
| --- | --- | --- |
| All that read | Prompt line: make independent reads and searches in the same round | 1.1 to 1.5 reads per round today |
| `builder` | No parallel writers inside it. Run touched tests while building and the full check once. Test whether `test-writer` earns its 26% | Checks are 55% of its time |
| `reviewer` | Number of lenses follows diff size: one pass for a small diff, lenses for a large one. One validator per file, not per finding. The lead does not re-read what a hunter quoted | 37% repeated opens |
| `verifier`, `reviewer` | Reuse the builder's check result for the same commit, if the system recorded it, not the agent | Same suite run two or three times |
| `architect` | Add the read-only `code-explorer` on Sonnet for wide changes | 53% of its time is reading, on Opus |
| `debugger` | Up to three read-only hypothesis checkers, only after a first hypothesis fails | No controlled evidence: benchmark before adopting |
| `scout`, `planner` | Nothing | Already short and cheap |

## What would change, by workflow

- **`dev-change`:** after the spec, start `reviewer` and `verifier` on the branch at the same time instead of in turn. The spec says whether the change splits into parts with no shared file; if not, one builder.
- **`adaptive-change`:** plan steps already have dependencies. Add the files each build step owns, and let steps with no shared file and no dependency run together, at most three.
- **`verify-change`:** run its checkers together and pass one recorded check result to both.
- **`bug-hunt`:** keep its shape. It already fans out over read-only areas, with limits.

Limits stay as they are until a benchmark shows they are the brake.

## An option to try: forks

Claude Code now has forks: a subagent that starts with the parent's whole conversation and reads the parent's prompt cache. That removes both the start-up cost and most repeated reading, which is our main waste. Our gate denies them today for agents with named subagents, because `fork` is not one of the names. The documentation does not say how forks behave with background tasks switched off, as ours are, so this needs a small trial first.

## Not known

- No study found the best size of a subtask on real work, or measured a pipeline like ours whose specialists fan out.
- No controlled result was found for parallel debugging hypotheses that each run an experiment, or for several spec drafts with a judge.
- Our time shares come from gaps between events, so they mix the tool's time with the model's. 159 builder tasks and 18 debugger tasks could not be lined up and are left out.
- "Repeated opens" counts a file opened by two workers, even if they read different parts.
