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
