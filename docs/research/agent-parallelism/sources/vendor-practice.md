# How do leading coding-agent products and teams use parallel agents and subagents in practice, and what do they advise for and against?

As of December 2026. For engineers running a lead-plus-specialists system on the Claude Agent SDK.

**How to read the evidence.** Numbers in brackets point to the Sources list, which gives the URL and date. Vendor documentation is undated unless stated and was fetched on 31 December 2026. Statements by a vendor about its own product or experiment are vendor claims; none of the results below were independently reproduced unless the text says so. **†** marks a detail first read as a fetch tool's paraphrase, not as quoted page text. For sources [20], [22], [23], [30] and [32], the main † details were then checked against the page a second time, and held or were corrected. For every other source, check the wording of a † detail before relying on it.

## Summary

The vendors whose guidance we read mostly recommend fan-out for independent, read-heavy work and warn about several agents writing code at once; OpenAI, Google and Microsoft's VS Code docs all say so [11][14][17]. Cognition, which argued against multi-agent systems in June 2025, now ships a coordinator that runs child Devins, but its April 2026 position still keeps writes single-threaded [18][19][20]†. The large builds that ran many writers at once (Anthropic, Cursor, Bun) report results only after adding structure: tasks that can be checked separately, planner and worker roles, a conflict process, or scripted workflows [26][28][30][32]. They also report failures at shared points such as one giant build, shared locks or shared git state [26][29][32].

Claude Code now supports all three places for the decision. Subagents can spawn subagents, by default up to three layers below the main conversation [1]; the lead can delegate turn by turn; and a dynamic workflow "moves the plan into code" [5]. Anthropic suggests subagents for a few delegated tasks per turn and workflows for dozens to hundreds of agents [2]. We found no controlled comparison of the three.

## 1. Claude Code and the Claude Agent SDK

Exact options and limits are in Table B. This section covers behaviour and advice.

### Subagents

- **Nesting is allowed.** The default is up to three layers below the main conversation. `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` changes it, and `1` turns nesting off [1].
- **Background is the default** for subagents spawned from the main conversation, except `web-fetch` [1]. Under `claude -p` and the Agent SDK, Claude can still choose to wait [1]. Background subagents lose most built-in tools [1].
- **Use them for** work with verbose output the main thread does not need, work needing specific tool restrictions, and self-contained work that can return a summary [1].
- **Stay in the main conversation for** frequent back-and-forth, phases that share significant context, quick targeted changes, and latency-sensitive work [1].
- **Known cost.** Many subagents that each return detailed results "can consume significant context" [1].
- **Model behaviour matters.** The docs say Claude Opus 5 delegates more readily than earlier models. The `claude_code` system-prompt preset tells it not to call Agent unless asked; a custom or absent `systemPrompt` does not [2].

### Forks

A fork is a subagent that inherits the parent's system prompt, tools, model and message history; only its final result returns [1]. It shares the parent's prompt cache, so Anthropic says it costs less than a fresh subagent when the task needs the same context [1]. A fork cannot start further forks [1]. Fork mode is on by default from v2.1.302 (v2.1.232 in the interactive terminal), and from v2.1.302 Claude can start forks in SDK applications with nothing configured [1][2].

### Agent teams

Teams are experimental and off by default [4]. They are **not available in Agent SDK sessions** or `claude -p` [4].

- **For:** research and review, new modules, competing hypotheses and cross-layer work. Anthropic suggests starting with 3–5 teammates and 5–6 tasks each [4].
- **Against:** "sequential tasks, same-file edits, or work with many dependencies", where a single session or subagents work better [4].
- **File conflicts:** teammates are not isolated in worktrees [7], and two editing the same file "leads to overwrites" [4].
- **Cost:** about 7x the tokens of a standard session when teammates run in plan mode [8].

### Dynamic workflows

A workflow is a JavaScript script, written by Claude and run by a runtime, that calls `agent()`, `parallel()` and `pipeline()` [5]. Intermediate results live in script variables, not in Claude's context [5]. Anthropic recommends one when a task needs more agents than one conversation can coordinate, or when the orchestration should be a script you can read and rerun [5]. Limits that matter in practice: no user input during a run, no direct file or shell access from the script, and resume only within the same session [5]. Subagents cannot call the `Workflow` tool [1].

Anthropic's own comparison [5]:

| | Subagents | Agent teams | Workflows |
|---|---|---|---|
| Who decides what runs next | Claude, turn by turn | The lead agent, turn by turn | The script |
| Where intermediate results live | Claude's context window | A shared task list | Script variables |
| What is repeatable | The worker definition | The team definition | The orchestration itself |
| Scale | A few delegated tasks per turn | A handful of long-running peers | Dozens to hundreds of agents per run |

### General guidance on splitting work

In a January 2026 post Anthropic put multi-agent token use at 3–10x that of a single agent for equivalent tasks, and advised splitting work only "when context can be truly isolated" [9]. Its June 2025 research-system post gave about 15x the tokens of a chat and called shared-context or dependency-heavy domains a poor fit "today" [10]. The baselines differ, so 3–10x, 7x and 15x cannot be compared.

## 2. Other products

| Product | Who triggers fan-out | Limits and nesting | How writers are separated | Advice for | Advice against or cost |
|---|---|---|---|---|---|
| OpenAI Codex [11] | User request, or project/skill instructions; proactive at the "Ultra" level | `agents.max_concurrent_threads_per_session`, default not published; `agents.max_threads` is a legacy alias. Depth: not found | Not found | Read-heavy work: exploration, tests, triage, summarisation | "Be more careful with parallel write-heavy workflows"; more tokens than one agent |
| Cursor [12] | User or the agent itself | Two levels of subagents; no concurrency figure found | Shared checkout by default; optional git worktree or cloud† | Context isolation; parallel workstreams | Single-purpose tasks suit a skill†; five subagents use about five times the tokens |
| Copilot CLI `/fleet` [13] | User, then an orchestrator agent splits the work† | Not found | Not found | Independent tasks with clear boundaries | Little or no gain on sequential work; may use more AI Credits |
| VS Code Copilot [14] (15 Dec 2026) | User or main agent | Nesting off by default in the Local harness, maximum depth five when on | "Separate contexts don't guarantee separate files" | Tasks that do not depend on each other's results | Quick lookups and small edits; total cost may not fall |
| Google Antigravity [15] | Planner agent, from each agent's description | Nesting depth 10; no concurrency figure found | Workspace modes `inherit`, `branch` (worktree), `share`†; default not found | Research sweeps, security audits, parallel builds | One hard, tangled problem such as a race condition† |
| Gemini CLI [16][17] | Main agent, or `@name`† | No nesting; `max_turns` 30, `timeout_mins` 10 | Not found | Parallel subagents supported (15 Apr 2026) | "Exercise caution" with heavy code edits; usage limits hit faster |
| Google Jules [35] | Not found | Not found | Works in a virtual machine that clones the code | Not found | Not found |
| Factory custom droids [21] | Parent agent, through the Task tool | No nesting; no concurrency figure found | Not found | Keeping the parent session "focused and lean" | Not found |
| Devin [19] (19 Mar 2026) | Main Devin session as coordinator | No cap stated†; one example uses 10 at a time | One virtual machine per child | Large work that would clutter one context | See Cognition below |
| Amp [23] (4 Dec 2026) | Lead agent or user† | Not found | Subagents cannot talk to each other or be steered by the user† | Not found | Not found |

The Cursor documentation URL redirected to `docs.grok.com`, whose text refers to "Grok Build". We treat it as Cursor's current page but could not confirm why it moved.

### Cognition: the original position and the revision

**June 2025, "Don't Build Multi-Agents".** Two principles: share full agent traces, not only messages; and "actions carry implicit decisions, and conflicting decisions carry bad results". It concluded that agents working in collaboration "only results in fragile systems" [18].

**March 2026, managed Devins.** The main session scopes the work and assigns pieces to child Devins, each in its own virtual machine. The stated reason is that in one long session "context accumulates, focus degrades" [19].

**April 2026, "Multi-Agents: What's Actually Working".**

- *What changed:* models have become "way more naturally 'agentic'" [20]. Cognition describes three working patterns: a reviewer with clean context, a smaller primary model that escalates to a stronger one†, and a manager with child agents ("map-reduce-and-manage") [20].
- *What did not:* the need for context engineering, and the preference for single-threaded writes, with extra agents contributing intelligence instead† [20]. It says most ideas in the swarm space "still don't see meaningful adoption" [20].
- *Reported failures:* managers over-prescribe, and agents wrongly assume their children share their state† [20].

The March product lets children work in parallel while the April post favours one writer. Our reading is that separate machines and a coordinating manager reconcile the two, but Cognition does not say so in the text we have.

### Factory: a coded runner around model-made plans

In the April 2026 account of Missions, an orchestrator agent plans and a runner "spawns a worker for each feature in order", each with fresh context [22]. Validators then review each worker, and a blocked mission returns to the user [22]. Factory reports one self-run example, a Slack clone: 16.5 hours, 185 agent runs and 38.8k lines, with fix features making up 34.4% of implementation work† [22].

## 3. Large parallel build experiments

| Experiment | What was parallel and how it was split | Conflicts | Cost and time | What failed |
|---|---|---|---|---|
| Anthropic C compiler, Feb 2026 [26] | 16 agents; each picked a different failing test. Tasks claimed by lock files in git† | "Merge conflicts are frequent"; agents resolved them | Nearly 2,000 sessions, two weeks, just under $20,000 | The Linux kernel was "one giant task", so agents hit the same bug and overwrote each other†. New features often broke old ones |
| Cursor browser and others, Jan–Feb 2026 [28][29] | Planners create tasks; workers finish and push. Typically peaks of several hundred agents | Locks failed, then optimistic concurrency, then planner/worker roles. An integrator role was removed as a bottleneck | Close to a week, over 1 million lines; dollar cost not found | 20 agents fell to the throughput of 1–3 under locks. Vague specs were amplified. A small steady error rate was accepted |
| Cursor SQLite in Rust, Jul 2026 [30]† | Planner and worker swarm rebuilding SQLite from its manual, four-hour cap | Old swarm: more than 70,000 conflicts before Cursor paused it. New swarm: under 1,000 in four hours, using a neutral merge agent and shared design documents | About $1,339 to $10,565, depending on the model mix | Old swarm: one file with 7,771 conflicts from 1,173 agents, and three separate SQL packages |
| Bun, Zig to Rust, May 2026 [32] | About 64 Claudes: four workflows, one worktree each, 16 Claudes per worktree. Split by file or crate, with separate implementer, reviewer (two or more) and fixer roles that varied by phase† | Agents sharing a worktree disrupted each other through git commands; `git stash` and `git reset` were then forbidden† | 11 days; about $165,000 at API prices† | Functions stubbed to make compilation pass†; 19 known regressions, which Bun says are fixed |

**Lessons the authors draw.**

- **Anthropic:** parallelism was easy with many separate failing tests and broke on one indivisible task. The team restored it by using GCC as a reference, so different agents could work on different kernel files† [26].
- **Cursor:** agents held locks too long or forgot to release them [28]. A design with a judge was "bottlenecked by the slowest worker", and a central quality gate also became a bottleneck [29].
- **Cursor again, in July:** it brought back a dedicated role for conflicts, a neutral third-party merge agent† [30].

**Independent criticism.**

- **C compiler:** John Regehr, who tests compilers, wrote in March 2026 that for production-compiler people it "isn't even a useful prototype", while also calling it impressive "at some level" [27].
- **Cursor's browser:** The Register reported in January 2026 that recent commits "do not compile cleanly" and noted "heavy reliance on existing projects like Servo" [31].
- **Bun port and SQLite swarm:** we did not find independent checks, and did not search in depth.

## 4. Parallel writers in practice

**Worktrees.** They stop agents overwriting each other's working files, but they do not remove merge work or contention for machine resources.

- incident.io reported in June 2025 running four or five Claude agents at once, each in its own worktree†, and still being "limited by local resources" [33]. Its published gains are single-task anecdotes, such as an 18% (30-second) improvement in API generation time for $8 of credit [33].
- Bun ruled out one worktree per agent because the repository was too large for the disk† [32].
- In Claude Code, isolated worktrees branch from the default branch, not the parent's current HEAD, unless `worktree.baseRef` is `"head"` [6]. A specialist's unmerged work is therefore not visible to an isolated child by default (our inference from that rule).

**File ownership.** The products differ on the default. Cursor subagents share the parent's checkout [12], Claude Code teammates are not isolated [7], and each managed Devin gets its own machine [19].

**Merge conflicts.** Three approaches appear in the first-hand accounts: let the writing agents resolve them (Anthropic) [26], let workers push under optimistic concurrency (Cursor, January) [28], or give them to a neutral agent (Cursor, July)† [30]. Adam Tornhill argued in June 2026 that merge conflicts have become a bottleneck for agentic coding, but offers no measurements† [34].

**Contracts first.** The closest evidence is Cursor's July design: planners record decisions in shared documents, code references them in a way the compiler checks, and a reconciler merges conflicting documents† [30]. That run changed several things at once, so the drop in conflicts cannot be credited to contracts alone. We found no team with a separate measured result for contracts first or for merge queues.

**Across these accounts** (our inference), parallel writing worked where units could be checked independently, such as tests, files, crates or compile errors. It broke at a shared point, such as one build, one hot file, a lock or shared git state.

## 5. Where the decision to fan out can live

| Place | Who supports it | Stated reasons | Stated limits |
|---|---|---|---|
| **The worker** (a specialist spawns its own helpers) | Allowed by Claude Code to three layers [1], VS Code to five but off by default [14], Antigravity to ten [15], Cursor to two [12]. Cognition's "smart friend" lets the primary model decide when to ask† [20] | Keeps verbose work out of the caller's context [1] | Gemini CLI and Factory droids forbid it [16][21]. Claude Code teammates cannot start teams [4]. Cognition reported that a weak primary model escalated poorly† [20] |
| **The lead** | Cognition's managed Devins [19], Cursor's planners [28], Copilot `/fleet` [13], Amp† [23] | One place scopes the work; children start with clean, narrow context [19] | Results return to the lead's context [5]. Managers over-prescribe† [20]. Cursor's central integrator and quality gate became bottlenecks [28][29] |
| **Deterministic code** | Claude Code workflows [5], Factory's Missions runner [22], Bun's workflows† [32]. Dex Horthy argues that your code should own control flow, though not about fan-out specifically [25] | Repeatable and readable orchestration; results stay out of the model's context; larger scale [5] | No user input mid-run; resume only in the same session [5] |

These are not exclusive. Factory has a model write the plan and code run it [22], and in Claude Code the script itself is usually written by Claude [5]. We found few explicit arguments for worker-level fan-out: vendors document it as a capability with a depth cap rather than argue for it.

## Contrarian views

- **Multi-agent is not needed yet.** Geoffrey Huntley (January 2026) runs one process in a loop on one repository and says of multi-agent: "At this stage, it's not needed" [24].
- **Unstructured swarms are a distraction.** Cognition calls that approach "mostly a distraction" [20], while selling a coordinator with children [19].
- **Scale is not quality.** The Register's and Regehr's reviews show that large output from many agents can fall well short of production use [27][31].

## Where sources disagree

- **A central integrator.** Cursor removed one in January 2026 as a bottleneck [28] and added a neutral merge agent by July† [30]. The harness changed between the two, so this is not a clean reversal.
- **Parallel writers.** Cognition prefers single-threaded writes† [20]; Cursor and Bun ran many writers [28][32]. The latter were large, bounded projects with dedicated conflict handling or strict git rules.
- **How deep to nest.** Defaults run from none (Gemini CLI, Factory) to ten levels (Antigravity) [15][16][21]. None of the pages we read justifies its number.
- **Claude Code's concurrency default.** The current page says 64 or 32 depending on memory [1]; a search summary showed 20, probably from an older version. We use the current page.

## Confidence and gaps

- **Claude Code and SDK options: high.** Official documentation, read directly; it changes often.
- **Vendor advice to be careful with parallel writes: high.** Several vendors say it independently.
- **Large-build figures: medium to low.** Self-reported and not reproduced. The Cursor July and Bun figures match the vendors' pages, but nobody independent has confirmed them in the sources we read.
- **Citation check: partial.** Budget allowed a second check of 19 claims on five pages ([20], [22], [23], [30], [32]): 16 supported, 3 partly supported, none unsupported. The other citations rest on the research workers' quotes, and the corrected sentences were not checked again.
- **Worker, lead or code: medium** for who supports which; there is **no comparative evidence** on which works better.
- **Not confirmed about Claude Code:** the versions that introduced nesting, background by default, agent teams and CLI workflows; the Python SDK version for workflows; a default for `maxTurns`. A search result says the per-session cap `CLAUDE_CODE_MAX_SUBAGENTS_PER_SESSION` (once 200) was removed in v2.1.224; we could not verify this. `isolation` is missing from both `AgentDefinition` listings we read, but we did not open the TypeScript reference page.
- **Not found about others:** Codex's depth limit and default concurrency; Copilot CLI limits; Copilot cloud agent; Jules's concurrency; Cursor's concurrency cap; Amp's limits and its reasons for leaving delegation to the lead.
- **Not covered:** Augment, Warp, Replit, OpenHands, and Steve Yegge's Gas Town. LangChain's guidance and Factory's separate post on serial execution surfaced only in search summaries, so no claims rest on them.

## Table A. Patterns

| Pattern | Who uses it | For which work | Reported result | Known failure |
|---|---|---|---|---|
| Read-only fan-out | Advised by OpenAI [11]; Antigravity suggests research sweeps and audits [15] | Exploration, triage, summarising | No measured result found | Detailed returns fill the parent's context [1]; higher token use [11] |
| Lead with isolated children | Devin [19] | Large work split by service or package | No measured result found | Over-prescribing; false belief in shared state† [20] |
| Single writer plus advisers | Cognition† [20] | Review, escalation on hard decisions | No figure we could verify | A weak primary model escalates poorly† [20] |
| Planner and workers, many writers | Cursor [28][29][30] | Browser, migration, SQLite rebuild | Over 1 million lines in about a week [28]; conflicts cut from over 70,000 to under 1,000† [30] | Lock contention, hot files, amplified bad specs [29]; code criticised as not compiling cleanly [31] |
| Peers claiming tasks from a shared list | Anthropic C compiler [26]; Claude Code agent teams [4] | Many separate failing tests; research and review | Compiler built for just under $20,000 [26] | One giant task stops parallelism [26]; same-file overwrites [4] |
| Coded runner, workers in sequence | Factory Missions [22] | Multi-feature builds | One example: 16.5 h, 185 runs† | 34.4% of implementation work was fixes† |
| Scripted workflow, many workers | Bun† [32]; Claude Code workflows [5] | Large mechanical ports, sweeps | Port merged in 11 days, about $165,000† [32] | Shared git state; stubbed functions†; 19 regressions [32] |
| One agent per worktree, run by a person | incident.io [33] | Several unrelated tasks | Single-task anecdotes only | Local databases, ports and services contend† |
| Single looped process | Huntley [24] | One repository, one task at a time | Author's opinion; no measurement | Not found |

## Table B. Current Claude Code and Agent SDK options and limits

### Subagent definition

Python uses the same camelCase names as TypeScript; snake_case raises a `TypeError` [3]. Claude Code ignores unknown frontmatter fields without an error [1].

| Option | Values and default | Frontmatter [1] | SDK `AgentDefinition` [2][3] |
|---|---|---|---|
| `description` | Required | Yes | Yes |
| `prompt` | Required in the SDK | File body | Yes |
| `name` | Required, up to 256 characters | Yes | Key of the `agents` map |
| `tools` | Omitted: inherits every tool available to subagents | Yes | Yes |
| `disallowedTools` | Applied before `tools` | Yes | Yes |
| `model` | `sonnet`, `opus`, `haiku`, `fable`, full ID, `inherit` | Yes | Yes |
| `effort` | `low`, `medium`, `high`, `xhigh`, `max`; SDK also accepts a number | Yes | Yes |
| `maxTurns` | No default stated | Yes | Yes |
| `background` | `true` keeps it in the background | Yes | Yes |
| `permissionMode` | Unset: inherits | Yes | Yes |
| `skills` | Full content preloaded; first 32 names | Yes | Yes |
| `mcpServers` | Names or inline definitions | Yes | Yes |
| `memory` | `user`, `project`, `local` | Yes | Yes |
| `initialPrompt` | Used only when the agent runs as the main session | Yes | Yes |
| `omitClaudeMd` | v2.1.271 | Yes | TypeScript v0.3.271+; absent in Python |
| `autoCompactWindow` | Integer of at least 100,000; v2.1.296 | Yes | TypeScript v0.3.296+; absent in Python |
| `isolation` | `worktree` | Yes | Not listed |
| `hooks`, `color` | – | Yes | Not listed |
| `experimental.cacheTtl` | `5m`, `1h`; v2.1.248 | Yes | Not checked |

### Limits and precedence

| Item | Current value |
|---|---|
| Nesting depth | Three layers below the main conversation; `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`, `1` disables [1]. The SDK limits section applies to TypeScript v0.3.219+ and Python v0.2.127+ [2] |
| Concurrent subagents | From v2.1.349: 64 on machines with more than 4 GB of memory, otherwise 32; `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS`. Workflow agents and teammates do not count [1] |
| Spend | `maxBudgetUsd` / `max_budget_usd`, no default. At the limit it refuses new subagents and stops background ones [2] |
| Model, first match wins | Per-call `model`; definition `model`; `CLAUDE_CODE_SUBAGENT_MODEL`; parent model. `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1` overrides the first two (v2.1.257+) [1] |
| Effort | Per-call `effort` from v2.1.292; `CLAUDE_CODE_EFFORT_LEVEL` beats it and the definition [1] |
| Background | Default on. `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` forces waiting [1] |
| Restricting child types | `Agent(type)` inside a subagent definition does not restrict types; the list is ignored there [1] |
| Same-name agents | Programmatic definitions override files [2] |
| Forks | On by default from v2.1.302; `CLAUDE_CODE_FORK_SUBAGENT=0` turns them off [1]; in the SDK, deny `Agent(fork)` [2] |
| Worktrees | In `.claude/worktrees/`, from the default branch unless `worktree.baseRef: "head"`. Clean ones can be removed at finish; those with changes or unpushed commits are kept. Ignored files are copied only through `.worktreeinclude` [6] |
| Agent teams | `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`; not in the SDK; one team per session, no nested teams, no hard size limit [4] |
| Workflows: concurrency | Up to 16 by default, fewer with fewer CPUs; `CLAUDE_CODE_WORKFLOW_MAX_CONCURRENT_AGENTS` 1–256 (v2.1.269+) [5] |
| Workflows: totals | 1,000 `agent()` calls per run; 4,096 items per `parallel()` or `pipeline()`; a stalled agent restarts at most five times [5] |
| Workflows: size guideline | `workflowSizeGuideline`: `small` under 5, `medium` under 10 (default; `small` on Pro), `large` under 50, `unrestricted`. Advice, not a cap [5] |
| Workflows: SDK | `Workflow` tool, TypeScript v0.3.149+ [2]; Python version not stated |

## Rerun inputs

- **Question:** How do the leading coding-agent products and teams use parallel agents and subagents in practice, as of December 2026, and what do they advise for and against?
- **Date:** 31 December 2026.
- **Queries:** Claude Code per-session subagent limit; Codex subagents max_threads max_depth; Cursor docs subagents parallel; Copilot CLI /fleet; Gemini CLI and Antigravity subagents; Codex worktrees; Cognition multi-agents working 2026; Devin manages Devins; Factory missions architecture; Amp subagents oracle Puck; Gas Town, Ralph loop, deterministic orchestration; LangChain multi-agent; Bun Rust rewrite parallel Claudes; Cursor agent swarm 2026; FastRender criticism; incident.io worktrees; Claude C compiler criticism; merge conflicts and merge queues.
- **Budget:** $3.00 task limit; four workers, one round, no gap round.

## Sources

Documentation pages are undated and were fetched on 31 December 2026.

1. Claude Code, subagents: https://code.claude.com/docs/en/sub-agents.md
2. Agent SDK, subagents: https://code.claude.com/docs/en/agent-sdk/subagents.md
3. Agent SDK, Python reference: https://code.claude.com/docs/en/agent-sdk/python.md
4. Claude Code, agent teams: https://code.claude.com/docs/en/agent-teams.md
5. Claude Code, dynamic workflows: https://code.claude.com/docs/en/workflows.md
6. Claude Code, worktrees: https://code.claude.com/docs/en/worktrees.md
7. Claude Code, parallel agents overview: https://code.claude.com/docs/en/agents.md
8. Claude Code, costs: https://code.claude.com/docs/en/costs.md
9. Anthropic blog, 23 January 2026: https://claude.com/blog/building-multi-agent-systems-when-and-how-to-use-them
10. Anthropic Engineering, 13 June 2025: https://www.anthropic.com/engineering/multi-agent-research-system
11. OpenAI Codex, subagents: https://learn.chatgpt.com/docs/agent-configuration/subagents.md
12. Cursor, subagents: https://cursor.com/docs/subagents.md (redirects to https://docs.grok.com/build/agents-window/subagents.md)
13. GitHub Copilot CLI, fleet: https://docs.github.com/en/copilot/concepts/agents/copilot-cli/fleet
14. VS Code, subagents, 15 December 2026: https://code.visualstudio.com/docs/copilot/agents/subagents
15. Google Antigravity, subagents: https://antigravity.google/docs/subagents?hl=en
16. Gemini CLI, subagents: https://geminicli.com/docs/core/subagents/
17. Google Developers Blog, 15 April 2026: https://developers.googleblog.com/en/subagents-have-arrived-in-gemini-cli/
18. Cognition, 12 June 2025: https://cognition.com/blog/dont-build-multi-agents
19. Cognition, 19 March 2026: https://cognition.com/blog/devin-can-now-manage-devins
20. Cognition, 22 April 2026: https://cognition.com/blog/multi-agents-working
21. Factory, custom droids: https://docs.factory.com/cli/configuration/custom-droids
22. Factory, 10 April 2026: https://factory.com/news/missions-architecture
23. Amp, models and subagents, 4 December 2026: https://ampcode.com/docs/markdown/models-and-subagents
24. Geoffrey Huntley, 17 January 2026: https://ghuntley.com/loop/
25. 12-factor agents, factor 8, undated: https://raw.githubusercontent.com/humanlayer/12-factor-agents/main/content/factor-08-own-your-control-flow.md
26. Anthropic Engineering, 5 February 2026: https://www.anthropic.com/engineering/building-c-compiler
27. John Regehr, 2 March 2026, updated 17 March 2026: https://john.regehr.org/writing/claude_c_compiler.html
28. Cursor, 14 January 2026: https://cursor.com/blog/scaling-agents
29. Cursor, 5 February 2026: https://cursor.com/blog/self-driving-codebases
30. Cursor, 20 July 2026: https://cursor.com/blog/agent-swarm-model-economics
31. The Register, 26 January 2026: https://www.theregister.com/2026/01/26/cursor_opinion
32. Bun, 8 July 2026 (work done in May 2026): https://bun.com/blog/bun-in-rust
33. incident.io, 27 June 2025: https://incident.io/blog/shipping-faster-with-claude-code-and-git-worktrees
34. Adam Tornhill, 2 June 2026: https://adamtornhill.substack.com/p/why-merge-conflicts-became-the-new
35. Google Jules, docs: https://jules.google/docs/
