# E10 briefs

What each builder task of E10 gets. Design: [e10-close.md](e10-close.md). "Every task" of [e8-briefs.md](e8-briefs.md) holds here too, word for word: read it first. Unit tests of a use case go in `test/core/<entity>/`. Existing tests keep every case and change only how they build what they test.

## E10 slice 1: metrics, the log and the database tab

Check first that `src/features/evals/ports/store.ts` does not exist and `src/ports/store/metrics.ts` does; if not, you are on a wrong base: stop and say so.

1. **`core/metrics`.** The types of `src/ports/store/metrics.ts` and `metrics-facts.ts`, the series arithmetic of `src/core/app/queries/metrics-series.ts` and the roll-up arithmetic of `src/adapters/out/sqlite/queries/metrics-rollup.ts` (groups, percentiles, cost by the thread list's rule: everything that works on facts and not on the database) go to `core/metrics/domain/model/`, by what they describe. `TooManyBuckets` becomes a `DomainError` of kind `invalid` in `domain/errors/`, same text. The port `MetricsReader` in `ports/out/` only reads facts; `SqliteMetricsReader` keeps every query of `queries/metrics-facts.ts` character for character. Queries: `get-metrics` and `list-metrics-turns`. `combinedCost` is used by the thread list too: it moves to the entity whose rule it is, and both ask it there.
2. **The routes**: `adapters/in/http/metrics/{get-metrics,list-metrics-turns}.route.ts` with a request class each. Today's texts, the order of the checks and the statuses stay. What is read from the clock today comes from `Clock`. Setting `configured` on the rows of `by=agent` is the use case's (it asks `list-agent-specs` through its in port). Rows are not changed in place.
3. **The log**: `LogRow` to `core/gate/domain/model/`, `AuditLogReader` in `core/gate/ports/out/`, the query `list-log` beside the gate's queries; `print-log.cli.ts` and the route that shows the log ask it.
4. **The database tab** has no rule and no entity. Its port `DbTableReader` with its types goes to `core/shared/`, the allow-list of tables beside it; the route reads the port directly. Write this one exception into `docs/standards/patterns.md`, for this tab alone.
5. `src/contract/wire.ts` keeps exporting the same names for the page. `web/` imports from the contract only where it does so today; files of `web/` that import `ports/store/metrics.ts` import the type from `src/contract` instead.

`Store` in `src/ports/store/store.ts` keeps working: give it fields for the new readers and drop `metrics`, `metricsTurns`, `log`, `tableCounts` and `readTable`. Another builder is in the worktree files (`src/adapters/out/git`, `src/core/domain/worktree-sweep.ts`, `src/ports/workspace.ts`): leave those.

Tests to run: `test/metrics*.test.ts`, `test/server.test.ts`, `test/sqlite*.test.ts`, `test/contract-golden.test.ts`, `test/plugin-agents-in-adapters.test.ts`, `test/features/ports-golden.test.ts`, `test/layers.test.ts`, the CLI's log tests, `web/test/metrics*`.

## E10 slice 2a: worktrees, their rules and their list

Check first that `src/core/domain/worktree-sweep.ts` exists; if not, you are on a wrong base: stop and say so. The sweep removes folders and pushes branches, and it is off on the live server: nothing may change in what it removes, keeps, pushes or says.

1. **The port of a task's folder.** `src/ports/workspace.ts` becomes `core/worktree/ports/out/workspace.gateway.ts` (`Workspace` is `WorkspaceGateway`), its adapter `adapters/out/git/git-workspace.gateway.ts`.
2. **The rules.** `src/core/domain/worktree-sweep.ts` is split into `core/worktree/domain/model/`: `instance-name.ts` (names of folders and branches), `tip-outcome.ts` (what may happen to a commit), `push-scan.ts` (what a push may carry, and the text of its pull request). Move the functions whole, with their comments; no expression changes. What they share goes to the file that owns it.
3. **The rules that sit in the adapter.** From `adapters/out/git/sweep-plan.ts`, what neither runs git nor reads a disk goes to the domain: the types of the plan (`SweepTip`, `SweepItem`, `SweepRepo`, `SweepPlan`, `TipRead`, and the facts of a repo, a worktree and its remote that the rules read), `folderBlockers` and its lists, `outcomeOf`, `summarize`, `oneRequestPerCommit`, `sayWhyHolderStays`, `workspaceBranches`, `ownBranches`, `attemptKey` and the limits. If one of them mixes a read and a rule, leave it and name it in the report.
4. **The holds** (`holds`, `taskTrees`, `huntOrigins`, `keptAfterTimeout`) ask tasks and threads. They become classes in `core/worktree/ports/in/`'s terms: `find-worktree-hold` and `find-hunt-origin`, queries that take the task and thread readers. The sweep asks them again right before each change, synchronously: keep that, the adapter gets them as in ports and calls them where it calls the functions today.
5. **The list of instances**: `listInstances` is the query `list-worktrees`; reading the folders, their commits and their state is `WorktreeReader` in `ports/out/` with its git adapter. `defaultWorktreesDir` goes beside that adapter or to `main`, where a path is chosen. `GET /api/agents/:id` and everybody else who asks for instances use the in port.

Do not touch `sweep-apply.ts`, `sweep-run.ts` or the CLI's `worktrees` command beyond their imports: that is slice 2b. Another builder is in `src/core/metrics` and `src/ports/store/`.

Tests to run: every `test/worktree*.test.ts`, `test/worktrees-cli.test.ts`, `test/agent-details-worktrees.test.ts`, `test/workspace*.test.ts`, `test/core/task`, `test/features/evals/*worktree*`, `test/layers.test.ts`. Run them in groups of four files; they make real repositories and are slow.

## E10 slice 2b: the sweep as use cases

After 2a. Check first that `src/core/worktree/domain/model/tip-outcome.ts` exists; if not, you are on a wrong base: stop and say so. The warning of 2a holds.

1. **What stays in the adapter, on purpose.** Each change is checked again against git right before it is made, rule and read by turns. So the git steps stay together behind one port, `WorktreeSweepGateway` in `core/worktree/ports/out/`, with `plan` and `apply`, and call the rules of the domain. Say this in the comment of the port. `GitWorktreeSweepGateway` in `adapters/out/git/` joins `sweep-facts.ts`, `sweep-plan.ts` and `sweep-apply.ts`, which keep their names if each describes one thing; split a file above 400 lines by what it does.
2. **The report** is `SweepReportRepository` with a file adapter: append an entry, the last sweep, the tries that got no pull request, remember them. The rule "nothing is changed when what was done cannot be written down" stays true: the sweep proves it can write before it changes anything, and writes each entry as it happens.
3. **Use cases**: the queries `plan-worktree-sweep` and `get-last-sweep`, the command `sweep-worktrees`. Time comes from `Clock`; the abort signal is passed on.
4. **Entry points**: `adapters/in/timer/sweep-worktrees.timer.ts` (from `startSweeps`, same start, same one at a time, same stop) and `adapters/in/cli/worktree/*.cli.ts` for `worktrees`, `--prune` and its report, same lines, same exit codes. `commands.ts` loses them.
5. `main/worktree.module.ts` builds all of it once. Today `stack.ts` builds the sweep's queries again on every sweep, and the sweep gets them inside a `store` field: both go.
6. **Two use cases spell a gateway out inline**: `core/task/queries/resolve-task-workspace` and evals' `start-labelling-task` may not import the out port of `core/worktree`. What they ask, in which folder a task works, is the task's question: `taskWorkspace` becomes `TaskWorkspaceGateway` in `core/task/ports/out/`, evals asks for it through a port of its own or an in port of the task, and `WorkspaceGateway` goes if nothing is left of it.

Tests to run: as 2a, plus `test/cli*.test.ts`.

## E10 slice 3: `main`, and the last of the old ports

Three tasks: **3a** is points 1 and 2. Once it is merged, two run side by side and share no file: **3b** is the `stack.ts` half of point 3, and point 5; it does not touch `cli-main.ts`, `cli.ts`, `run.ts` or `adapters/in/cli`. **3c** is the `cli-main.ts` half of point 3, and point 4; it does not touch `stack.ts`, any `*.module.ts` or `src/core`. If one needs a file of the other, it says so in its report and leaves the file as it is.

After 1 and 2b. Check first that `src/core/metrics` and `src/core/worktree/commands` exist; if not, you are on a wrong base: stop and say so.

1. **Built once.** `ListPendingApprovals`, `ListPendingQuestions`, `FindTaskChain`, `GetTask`, `ExplainAction` and `CheckKeptAfterTimeout` are each built in several modules of `src/main`. Each is built in one module, its own entity's, and handed to the others. Where a command of the CLI starts no server, it joins the same modules. `git grep -hoE "new [A-Za-z]+UseCase\(" -- src | sort | uniq -c` shows no number above 1, or the report says why.
2. **`src/ports/store/store.ts` goes.** `main` takes what the class that opens the database gives, `SqliteStore`'s fields, by a type in `src/main`; a module asks for the repositories it uses, not for the store. The features' fields by declaration merging need a place of their own: `src/features/types.ts` or a file beside it. `src/ports` is empty and gone.
3. **`stack.ts` and `cli-main.ts`** are split by what they start, each file under 300 lines. The parsing of arguments and the usage text are the CLI's (`adapters/in/cli/`), not `main`'s. The order in which the server starts and stops its parts does not change: write that order down in a comment in `stack.ts`.
4. `commands.ts` and `format.ts` of the CLI: what is left in them goes to the entity it prints, or keeps a name that says what it is.
5. **One rule still reads**: `taskTrees` in `core/worktree/domain/model/task-tree.ts` is handed two functions that read tasks. Walking a tree by reading is a use case's step: it becomes a query of `core/worktree` that gives the tree of a task, which `find-worktree-hold` and `find-hunt-origin` ask. Each still reads a tree once per call, however many items ask for it.

For 3c: `main` keeps what it is for, joining modules and choosing the command; a command's own code goes to `adapters/in/cli/<entity>/`. `test/cli*.test.ts` and the contract goldens show that the usage text, every option, every message and every exit code stay the same.

Tests to run: `test/stack*.test.ts`, `test/server*.test.ts`, `test/cli*.test.ts`, `test/serve*.test.ts`, `test/main*`, `test/contract*.test.ts`, `test/features/registry.test.ts`, `test/layers.test.ts`, and the files whose support code you edited.

## E10 slice 4: the exceptions go

`test/layers-old-names.json` lists ten lines the rules of today would refuse. Each is fixed in the code, not allowed in the rules. Three tasks that share no file.

**4a. Another entity is asked through its own use cases**
1. `decide-approval`, `answer-question` and `record-task-tool-call` read a message with `MessageQueue.get`. They ask `FindMessagePort` instead.
2. `apply-task-changes` cancels the messages of a task's thread, and `fail-task-run` fails a message, both inside a larger transaction. Each gets a synchronous command of `core/message` that publishes nothing: `cancel-thread-messages` (gives the ids, as the queue does) and `fail-message`. `fail-task-run` reads the message with `FindMessagePort` and is given `maxAttempts`, a number, by `main`.
3. Every read and write stays in the transaction it is in now, in the same order. One test per command shows that a failure after it rolls it back.
4. `core/turn/ports/out/agent.runner.ts` names the out port of the agent. The engine runs turns and reads agents, so the port `AgentRunner` goes to the engine, beside what calls it, if the rules let the runners in `adapters/out` implement it there. If they do not, stop on this point and report it; do not change a rule.

**4b. The HTTP app holds no gate and no store**
1. `AppDeps.store` goes: the database tab gets `tables` (`DbTableReader`, the written exception of patterns.md), and nothing else of the store is left.
2. `AppDeps.gate` and the `audit` functions handed to the routes go: a use case is given `ActionPolicy` and `AuditLog` by its constructor, in `main`, and an entry point only builds the command. Where a turn's tool server wraps `audit` today, what it adds goes in the command.
3. What is audited, in which order, and what is decided stay the same: compare with the golden and chain tests.

**4c. The rules check only the new layout** (`test/layers/rules.ts`, `test/layers.test.ts`, the lists, `scripts/layers-legacy-prune.ts`)
1. Gone: `LEGACY_ROOTS`, `LEGACY_APP_IMPORTS`, `test/layers-legacy.json`, `legacyMayImport`, `legacyFiles`, `legacyViolations`, `stalePairs`, `pruneLegacy`, and every branch and place for `src/core/domain`, `src/core/app`, `src/ports` and a feature's old `app/`, with the script when nothing is left for it. A file in such a folder is now a violation like any file in an unknown place, and one test shows it for each.
2. `test/layers-old-names.json` and its functions stay until 4a and 4b are merged; they go in a last commit of the orchestrator.
3. No rule about the new layout gets weaker. A test that only used an old path as a sample gets a new one and keeps its case; a test about the old folders alone goes, and the report names it. `rules.ts` is split by what it checks, each file under 300 lines, in `test/layers/`.

## Slice 5: what the audit found

From the audit of `src/core` at `9c9ba4a8`. Each rule named here is in `docs/standards/patterns.md`. Behaviour stays the same except in 5a.1.

**5a. Task and message rules** (`src/core/task`, `src/core/message`, `src/core/workflow`, the task and thread routes, `src/contract`)
1. `reply-task` and `cancel-task` ask `checkTaskAction` again after the `await`, so a reply to a task that ended while the gate decided is refused, not lost. A failing test first for each: the gate's promise is held, the task ends, and the reply (or cancel) is refused and writes nothing.
2. `Task` has no `workflow` and `step`, and `ThreadSummary` neither. `annotate-tasks` returns a map by task id (as `list-thread-workflows` does), and a response at the edge joins the two. The JSON stays byte for byte the same, field order included; the contract's types keep the fields for the page.
3. Rules to the domain: who is told of a cancel (`knows` in `apply-task-changes`), `waitsOnSubtask` in `settle-task-run`; `overBudget`, `ownBudgetLeft` and `cancelRefusal`, which need one task only, go in the `Task` companion.
4. Written once: a message is still active (`queued` or `claimed`), in `message/domain`, used by `task-run.ts`, `list-worktrees` and 5b's hold; a thread waits on the human, over the two pending lists; the check for a blank input, asked by `create-task` before the gate and by `Task.create`; `clip` of `task-milestone.ts` and `notice.ts`.
5. `ApplyTaskChanges` ends a failed task with the same steps as `FailTask`: one of them uses the other, if the order of writes and events stays the same.
6. `ReadThreadMessages` and `ListThreadMessages`: the ports say which one throws on an empty thread.
7. `threadGraph()` is given the subagents, `ThreadGraph` is `readonly`, and so are `TaskEvent` and its parts.
8. `StartTaskRun` and `NotifyTaskCaller` say "Runs inside the caller's transaction." The comment at `message.ts:5` says which kinds are used.

**5b. The other entities** (`src/core/{agent,approval,gate,plugin,schedule,shared,subscription,turn,worktree}`, `src/adapters/out/git/git-workspace.gateway.ts`, their repositories)
1. `find-worktree-hold`: the reasons, their order and the days of grace are a pure function in `worktree/domain`, given what the use case read. It uses `Task.isFinal`. The query may return a function (written exception); what is read, and when, stays the same. "Still active" of a message comes from 5a: until it is merged, keep one local line and say so in the report.
2. The two checks of `taskWorkspace` that need the agent alone ("has no default workspace", "does not work in a folder") move to a domain function of the agent, asked first by `resolve-task-workspace`; the gateway only finds the folder's repo top. Same texts, same order.
3. `rejectedByPerson`: the repository returns the rejected requests and the use case filters with `Approval.rejectedByPerson`. Same order.
4. `subscribe`: `Subscription` decides what a repeat keeps and takes and where a new subscriber starts; the repository stores the result, in one unit of work.
5. `TraceSettingsRepository.put` does not validate again. `read-decision-trace`: the repository returns a parsed trace, not JSON text, with the same answer for a broken one.
6. `Schedule.create` makes every new schedule. `isObject` and `isMapping` are the shared `isRecord`. The grant check of `decide-approval` and `list-approvals` is one function.
7. `find-run-steps` and `find-workflow` catch the error of a broken folder alone and rethrow the rest; a test for each.
8. `SubscriberState` and `Notice` are `readonly`. The comment of `core/shared/refused.error.ts` says what it is for now: an MCP tool that refuses bad arguments.

## Slice 6: what the audit found at the edges and in `main`

From the audit of `engine`, `adapters`, `main` and `features` at `9c9ba4a8`. Behaviour stays the same: statuses, bodies with their field order, texts, exit codes; no golden changes. Slice 5 is merged first.

**6a. The agent routes and the app** (`src/adapters/in/http/agent/`, `src/adapters/in/http/app.ts`, `src/core/agent`, `src/core/engine`)
1. `GET /api/agents`, `GET /api/agents/:id` and `GET /api/teams` each ask one query, in the entity or the engine as the imports allow (they join teams, approvals, questions, messages, workflows and plugins), and a response shapes its answer. No route reads `WorkflowRepository`: `workflows` leaves `EntityDeps` if nothing else needs it there. The `try`/`catch` of `list-agents.route.ts` goes, its behaviour stays. How often each file is read may go down, never up.
2. The `runs` and `liveTurns` maps of `createApp` and what feeds them from events become a Registry in `core/engine`, built in `main`. `events` and `turns` are required fields; `createApp` builds no object of ours.
3. "The plugin of an id is what comes before the dot" is one function in `core/plugin/domain/model/`, used by `team.response.ts`, `workflow-row.response.ts`, `swipl/rules.ts` and `definition-folders.ts`.

**6b. The features' entry points** (`src/features/*/adapters/in/`, the error mapper, three core routes)
1. No `try`/`catch` in `get-scorecards`, `open-report` and `list-registered-plugins`: the mapper gives the same statuses and bodies.
2. A request class for `change-labelling-settings`, `record-label`, `open-report`, `list-threads`, `list-subagent-runs` and `wait-for-notices`, as `task/list-tasks.request.ts` does it; today's texts with `wrongShape`, today's defaults and clamps, each with a table test written against the old code first.
3. A `DomainError` of a feature's turn tool becomes `error: <message>` in one place, the chain's execute step (`engine/tool-call/steps/execute-call.ts`), and where a call is resolved if a tool refuses there. The catches in the tools of evals, feedback, memory, plans and plugins go when they do only that; one that adds its own words stays, and the report names it. What the audit row, the step and the metrics say of such a call stays the same.

**6c. `main` builds, and no more** (`src/main/`, `src/core/schedule`, `src/core/engine/dispatcher.process.ts`, `src/core/agent/domain`)
1. The loop of `schedule.module.ts` is a command of `core/schedule`, `fire-due-schedules`: same order, same warnings, same count.
2. The CLI builds the workflow use cases once: `taskDeps` is given them.
3. "Load the plugin roots, warn once, fall back" is one function, used by the stack and the CLI.
4. `stackDispatcher` takes the agents from the repository, if its warnings and the moment it reads the folders stay the same; which agents are instantiated, and their task limits, are functions of `core/agent/domain/model/`.
5. `decide()` of the dispatcher is a use case, `decide-turn`, beside `start-turn` and `deny-turn`: same reads in the same order.
6. `git-workspace.gateway.ts` exports the class; `main` builds it.

## Slice 7: what the audit found in the out adapters and the engine

From the audit at `6c25dfb5`. Slices 5 and 6 are merged first. Behaviour stays the same except where a point says so.

**7a. Turns** (`src/core/engine`, `src/adapters/out/{claude,antigravity,headless}`, `src/core/worktree/domain`, `src/adapters/out/git/{worktree,git-task-branch.reader}.ts`, `src/adapters/in/mcp/external.ts`)
1. A command `core/engine/fail-turn`, beside `release-turn`: in one unit of work it leaves a message that is no longer `claimed` alone and answers `cancelled`, as `release-turn` does, and otherwise fails it for good. The three headless runners call it in place of `messages.fail`; each asks first whether the runner stopped the turn, so a timeout is released. **Changed on purpose:** a turn of the SDK runner cancelled in its budget wrap-up stays cancelled, and one that times out there is released. A failing test first for each.
2. Which worktree a turn has is one domain function in `worktree/domain/model/instance-name.ts` (`worktreeThread`, `worktreeName` move there): none for a toolless agent or `worktree: false`. `turnWorkdir` and the task-branch reader both ask it.
3. `withPendingCreates(facts, creates)` in `core/task/domain/model/` returns new facts; `prepare-task.ts` uses it.
4. Written once: the earlier messages of a thread (`code.runner.ts`, `turn-context.ts`), and `team:<id>` becomes its lead (`resolve-call.ts`, `prepare-task.ts`).
5. `mcp/external.ts`: a `DomainError` or `RefusedError` keeps its text. **Changed on purpose:** anything else is logged on stderr and answered with `error: internal error`.

**7b. Threads and loading** (`src/adapters/out/sqlite/queries/`, `src/core/message/domain`, `src/adapters/out/definitions`, `src/core/engine/after-turn.ts`)
1. The title of a thread, whether it failed and whether it was stopped are functions of `core/message/domain/model/`. The reader gives them facts, read with as many queries as today and no message bodies beyond the first: the thread list of the live database (thousands of messages) must not get slower. Each rule gets a table test, and the existing ones stay.
2. The header of a task's message and the pattern that recognises it sit together in `task-notice.ts`; the `Workflow: ` prefix is written once.
3. An unreadable file of an agent's folder is an `AgentConfigError` from the loader, as a broken one is. `configRead` of `definitions/config-read.ts` does this for workflows already: use it. `fs-agent.repository.ts` and `loadable` catch that class alone, so one bad folder still hides only its agent and a bug is no longer hidden. `after-turn.ts` prints what it catches, since the turn has ended.

Left as it is, and said in the final report: `when-free.ts` knows the code `SQLITE_BUSY`.

## Slice 8: what the audit found in the features

From the audit at `6c25dfb5`. Slices 5 and 6 are merged first. Answers and texts stay the same; what changes is that writes which belong together are one commit. For each such point, a failing test first: a later write fails and nothing of the earlier ones is left, and no event was published.

**8a. Evals** (`src/features/evals`)
1. `open-report`: all its writes are one unit of work, `start-investigation` among them. That one becomes a command that runs inside the caller's transaction (it says so, publishes nothing and returns the queued messages), and `open-report` publishes after the commit. A refusal such as "no investigator" still leaves the report open with its `startError`.
2. `close-report`: the verdict and every reply are one unit; publish after it.
3. `conclude-eval-run` and `propose-changes`: the writes of each are one unit.
4. `cancel-eval-run`: a `DomainError` of a trial's cancel is ignored as now; anything else is logged, since nothing waits for that promise.
5. The check for an outdated answer in `submit-label` is a function of the domain. The final states in the SQL of `sqlite-report.repository.ts` come from `Task`, as parameters.

**8b. Feedback, memory, plans, model health** (`src/features/{feedback,memory,plans}`, `src/core/model`, `src/adapters/out/models`, readonly types in `core/{gate,turn,worktree}`)
1. `give-feedback` reads the row again in one unit after the `await`, before `setTriage`. If another submission won meanwhile (the row has a running triage, or no longer asks for one), the triage task just made is stopped and the stored row is answered. Two failing tests first, with the task's promise held.
2. `read-reactions` rethrows what is not a `DomainError` to its outer catch; `find-task-plan` catches `AgentConfigError` alone. A test for each.
3. `Health` of `core/model/domain`: the cooldown and limit rules are pure functions over a readonly `ModelHealth`, and the adapter that uses it (`catalog-model-gateway.factory.ts`) holds the map.
4. What `setApproval` changes in a plan is a function of `plan.ts`; the repository stores it.
5. Written once: the text and length check of a memory note (`remember-note`, `note-change`; the stricter one wins only if the other never let such a text through, else keep both and say so); load a task and its children and make the `planView` (five places), as one query; the scope folder of a turn (three places).
6. `underReview` of `review-note` is a registry, `NoteReviewRegistry`, beside the command that fills it, built in the feature's module. `claude_memory` of `memory/index.ts` goes to its `domain/model/`, as the other features have it.
7. Values changed in place become `readonly`, with a function that returns the new one: `worktree-move.ts`, `instance-metrics.ts`, `gate-trace.ts`, `tip-outcome.ts`, `trackLiveTurns`. Only where no output changes.

Left as it is, and said in the final report: `get-label-item` answers with text that is JSON.

## Slice 9: what the last audit found in the definitions, the rules, the CLI and the system adapters

From the audit at `312488a2`. Slices 5 to 7 are merged first (7b changes the agent loader).

**9a. Definitions and rules fail closed** (`src/adapters/out/definitions`, `src/adapters/out/swipl`, `src/core/{agent,plugin,workflow}/domain`)
1. **Changed on purpose, failing tests first:** a `teams/` folder that exists and cannot be read holds its agents, as a team file that cannot be read does (ADR 0195): an entry in `broken`, and `foldersWithRules` says "no teams" for `ENOENT` alone. An `agent.md` broken while its turn runs holds that agent, as a broken `rules:` list does. An agents folder that cannot be read is reported in `sources.errors`. Use a fake that throws `EACCES` or a folder in place of a file, since tests may run as root.
2. To the domain, asked by the adapter: the keys a plugin agent may not set and the `devserver` ban; its default workspace; a subagent's skills are among its agent's; which workflows an agent may read and which its prompt lists.
3. Written once: a plugin's short workflow name falls back to core's (`workflow-listing.ts`, `workflows.ts`); which load errors fail a decision closed (the two policies, three places); `within` of `search-facts.ts`.
4. Catches that hide a bug or the real reason: `plugins.ts:68`, `teams.ts:79` and `:106`, `workflow-listing.ts:38` and `:93`, `skills.ts:64`, `subagents.ts:128`, `inventory.ts:12`, `prolog-agent-rule.reader.ts:22`. Each handles `AgentConfigError`, `ENOENT` and file errors with the real message, and rethrows the rest. Where a rethrow would stop the whole server for one folder, report it as that folder's error and say so in your report.
5. `models.ts`: a missing or broken catalog is a `ModelsConfigError`.
6. `loadAgentTools`, `loadSpecs` and `decisionFacts` are used by tests alone: they go to the tests' support. The comments that say "E2 fills it" and "are E4's" say what is true now.

**9b. The CLI and the system adapters** (`src/adapters/in/cli`, `src/adapters/out/system`, `src/adapters/in/mcp/stdio-bridge.ts`, the queries named)
1. `models` and `teams` of the CLI each ask one query, `GET /api/agents` the same one for what they share: agents with the kind of their model and who uses a model; agents in no team. Same output.
2. The advice for a refused token in `stdio-bridge.ts` names `--save`. **Changed on purpose:** the text.
3. `gate trace` of an unknown decision throws the query's own error; two bad command lines of `external-caller.commands.ts` are a `UsageError`. **Changed on purpose:** those two exit 2 with the usage, as every other bad command line.
4. `server-lock.ts`: only a missing lock counts as free, and only a dead pid as stale; a lock that cannot be read stops the start with its reason. A failing test first.
5. `notices-command.ts`: the waiter logs the error's code where it now logs nothing or `retry error`. `remove-external-caller` deletes the token file after the caller is removed.
6. `restart` of `self-update.ts` is made in `main` and passed in. `alive` of `notices-pids.ts` goes if `isWaiter` covers it, and a pid of another user is alive.

## Slice 10: what the last audit found in the domain models

From the audit at `aff9c7de`. Behaviour stays the same except where it says **Changed on purpose**.

**10a. Evals** (`src/features/evals`, `src/contract/evals.ts`)
1. `domain/model/since.ts`: a span so large that its date is out of range is the existing `ScorecardsError` (400), not a `RangeError`. **Changed on purpose.** A failing test first.
2. `domain/model/run-view.ts`: a case of a `running` or `interrupted` run with fewer results than its run's trials has `passHatK: null`, as `CaseSummary` says; the planned number is the run's. **Changed on purpose.** A failing test first; finished runs answer the same.
3. `grade.ts` and `task-sample.ts` ask `Task.isFinal`.
4. The `team:` prefix comes from `TEAM_PREFIX` and `namesTeam` of `core/agent/domain/model/team-address.ts` (`proposal.ts`, `scorecard.ts`, `run-trial.use-case.ts`, `cases-at.ts`, `sqlite-judged-item.reader.ts` as a parameter). `hearsByMessage` of `report.ts` is `hasInbox` of `core/task/domain/model/task-notice.ts` plus its own `system` check.
5. `confusion`, `cohenKappa` and `pairedDiff` of `stats.ts` go, with the tests that cover only them. `calibrate` stays as it is.
6. `ReportView` is a response: `adapters/in/http/report.response.ts` makes it, for the route, the tools and the CLI that show it; the contract declares its own type, and a test ties both as for the other responses. Same fields in the same order.
7. Written once each: the start of the UTC day (`label-job.ts`, `signal.ts`), "judge and labeller tasks are never judged" (`judge-sample.ts`, `labelling-item.ts`, `eval-item.ts`), `"runner:skipped"` (`run-plan.ts`, `run-view.ts`, `run-trial.use-case.ts`), `ItemJudgeRow` with `JudgedItem`, and `ItemJob.state` with `LabelJobState`.

**10b. Shared, feedback and memory** (`src/core/shared`, `src/core/task`, `src/core/agent`, `src/features/{feedback,memory}`, `src/adapters/out/definitions`, `scorecard-targets.ts` of evals, `fs-plugin-source.reader.ts` of plugins)
1. `AgentConfigError` has a readonly `problem`, the text without the file and field. `problemOf` in `scorecard-targets.ts`, and its copies in `plugin-snapshot.ts` and `fs-plugin-source.reader.ts`, go.
2. Whether a caller is `external:` is asked in one place, beside `externalName` of `core/shared/external-name.ts`: `task-notice.ts`, `agent-entry.ts`, `task-waits-on-human.error.ts`. Not evals' `report.ts`: 10a has it.
3. `SOURCES` of feedback's `feedback-values.ts` goes if only tests use it.
4. Memory's topic name limit of 48 is one constant (`topic-name.ts`, `worktree-move.ts`).
5. `reaction-candidates.ts` no longer cuts a summary before `reaction-prompt.ts` does, so that the model reads the `...` of a cut text. **Changed on purpose.** A failing test first.

## Slice 11: what the audit of the last models found

From the audit at `30075442`. Behaviour stays the same except where it says **Changed on purpose**.

**11a. Core** (`src/core`, `src/adapters/out/swipl`, the field lists of the features)
1. The rule for an agent's name is one pattern in `core/agent/domain/model/agent-id.ts`, used by `team.ts`, `rule-assignments.ts` (gate), `workflow.ts`, `adaptive-settings.ts` and the definitions adapter. What loads as an agent folder today is the rule: no agent that loads may stop loading, and a name that loads is valid everywhere. **Changed on purpose:** a workflow file may name `data_gen`. Table test over the names: letter, digit and underscore first and inside, dots, a plugin's. In `rules:` a capital or a leading `-` stays refused, as nothing there checks that the agent exists and a typo must deny. `scaffold.ts` of plugins is 11b's.
2. `SERVER_WIDE` of `plugin-agent.ts` goes: a field declares `coreOnly: true` in its own `FieldSpec`, core's fields and the features' alike, and `checkPluginKeys` is given them. Same keys refused, same texts; a test holds today's list.
3. `trace-steps.ts`: the chosen candidate is matched by name, decision and strength. **Changed on purpose:** two clauses of one name show the right one. A failing test first.
4. `ModelsConfigError` moves to `core/model/domain/errors/models-config.error.ts`.
5. `loopOutcome` is `passed` only when the last verdict passed; a completed run that was never checked is `accepted`, as its comment says. **Changed on purpose.** A failing test first.
6. Written once each: the order of a router's files (`byOrder`, in `workflow.ts`), the `file:` part of a subtask's first line (`workflow-title.ts`, used by `loop-run.ts` and by plans' `plan-progress.ts`; each keeps what it accepts today), `SUBAGENT_TOOLS` in `swipl/facts.ts`, `Strength`, and `str`, `num` and `list` of the two trace files.

**11b. Plugins** (`src/features/plugins`, `src/adapters/out/definitions/plugin-*.ts`)
1. An agent's code that is off carries a code, as `overlaps_core` does in `PluginIssue.code`; `codeOffIds` reads it and no text. The trust check makes that error, with its texts written once (`plugin-checks.ts`, `plugin-snapshot.ts`).
2. `format.ts` builds its list of refused keys from the fields with `coreOnly` (11a.2). **Changed on purpose:** `plugin_format` also names `judges_evals`, `runs_evals` and `labels_evals`, which the loader refuses already.
3. `scaffold.ts` checks agent names with the pattern of 11a.1, and the plugin id with the one check of `core/plugin/domain/model/plugin-manifest.ts`.
4. `plugin.ts` and `definition-folders.ts` use `within` of `plugin-imports.ts`. **Changed on purpose:** a workspace such as `..data` inside the repo is accepted. A failing test first.
5. `pluginOf` and `localName` split ids in `plugin-agents-section.ts`, `overlap.ts` and `plugin.ts`; `.agentbus` is one constant.
