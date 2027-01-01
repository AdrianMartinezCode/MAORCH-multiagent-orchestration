# E9 briefs

What each builder task of E9 gets. Design and file list: [e9-evals.md](e9-evals.md). "Every task" of [e8-briefs.md](e8-briefs.md) holds here too, word for word: read it first. Unit tests of a use case go in `test/core/evals/`; the tests of `test/features/evals/` keep every case, and change only how they build what they test.

## E9 slice 1: the records and the repositories

Check first that `src/features/plugins/adapters/in/turn/plugin.tools.ts` exists; if not, you are on a wrong base: stop and say so.

Nothing but moves and renames: no query changes, not one character of its SQL, no column, no migration. `app/` stays where it is in this slice; only its imports and the repository it is given change.

1. **The records are domain types.** The types and lists of `ports/store.ts` go to `domain/model/`, one file per entity, with today's comments:

   | File | Types (today's name, when it changes) |
   | --- | --- |
   | `eval-run.ts` | `EvalRun` (`RunRecord`, now in `domain/run-view.ts`), `EvalRunWait` (`RunWait`) |
   | `eval-result.ts` | `EvalResult` (`ResultRecord`), `RealJudgeRow` |
   | `label.ts` | `Label` (`LabelRecord`), `ResolvedLabel`, `LabelEvidence` |
   | `label-job.ts` | `LabelJob`, `LabelJobState`, `LabellingSettings` |
   | `judged-item.ts` | `JudgedItem`, `SampleCandidate` |
   | `finding.ts` | `Finding` (`FindingRecord`) |
   | `proposal.ts` | `Proposal` (`ProposalRecord`), `ProposalStatus`, `ProposalOutcome`. `app/proposals.ts` has its own `Proposal`, what the call asks for: it becomes `ProposedChange` |
   | `report.ts` | `Report` (`ReportRecord`), `ReportClose`, the kinds, verdicts, severities and statuses |
   | `scorecard-fact.ts` | `ScorecardScope`, `ScorecardFact`, `SampledGrade`, `FactRating`, `TaskCounts` |

   Every field is `readonly`. Code that changes a record it read builds a new one. The other files of `domain/*.ts` move to `domain/model/` as they are, `LabelError` and `ScorecardsError` to `domain/errors/`. `src/contract` keeps exporting the names the page uses (`export type { Report as ReportRecord }` where a name changed).
2. **Nine ports for one.** `ports/out/`, each interface with the comments its methods have today:

   | Port, and its field on the store | Methods (today's name) |
   | --- | --- |
   | `EvalRunRepository`, `evalRuns` | `create` (`createRun`), `finish` (`finishRun`), `running` (`runningRuns`), `interrupt` (`interruptRun`), `get` (`getRun`), `list` (`listRuns`), `setConclusions`, `costs` (`runCosts`), `addResult`, `results`, `addWait` (`addRunWait`), `takeWait` (`takeRunWait`), `waits` (`runWaits`) |
   | `LabelRepository`, `evalLabels` | `add` (`addLabel`), `list` (`labels`) |
   | `LabelJobRepository`, `labelJobs` | `settings` (`labellingSettings`), `setSettings` (`setLabellingSettings`), `list` (`labelJobs`), `insert` (`insertLabelJob`), `update` (`updateLabelJob`), `byTask` (`labelJobByTask`), `spend` (`labellingSpend`) |
   | `FindingRepository`, `evalFindings` | `add` (`addFinding`), `list` (`findings`) |
   | `ProposalRepository`, `evalProposals` | `add` (`addProposal`), `get` (`getProposal`), `setOutcome` (`setProposalOutcome`), `list` (`listProposals`) |
   | `ReportRepository`, `evalReports` | `add` (`addReport`), `get` (`getReport`), `list` (`reports`), `since` (`reportsSince`), `fromTask` (`reportsFromTask`), `openInvestigation`, `relinkStale`, `setInvestigation`, `close` (`closeReports`), `signalSeen` |
   | `ScorecardReader`, `scorecardFacts` | `facts` (`scorecardFacts`), `evalTaskIds`, `sampledGrades` |
   | `JudgedItemReader`, `judgedItems` | `items` (`judgedItems`), `candidates` (`sampleTasks`), `cachedVerdict`, `realRows` (`realJudgeRows`) |
   | `EvalTaskReader`, `evalTasks` | `trajectory`, `counts` (`taskCounts`), `rating` (`taskRating`), `exists` (`taskExists`), `rootRequester` |

   `ports/store.ts` and `EvalsStore` are gone; `FeatureRepositories` gets the nine fields by declaration merging, in a file of its own beside the ports, as feedback does.
3. **Nine classes for one**, `adapters/out/sqlite/sqlite-eval-run.repository.ts` and so on, each `Sqlite` + the port. SQL that two of them share (`EVAL_TASKS`, `ROOTS`, `TREE`, `MEMBERS`, `CHECKS`, `ratingOf` and the like) goes to `eval-sql.ts` beside them; row types and mappers to the class that uses them. `migration.ts` stays. The `stores` slot in `index.ts` builds the nine. `SCORECARD_FACTS_SQL` keeps being exported for its test.
4. **The callers.** A function of `app/` that took `store: Pick<EvalsStore, ...>` takes the repositories it uses, each under its field's name and no wider than it needs: `deps: { evalRuns: Pick<EvalRunRepository, "get">, evalProposals: ... }`. A caller passes `store` itself where it has all of them. No `bind`, no object that puts the nine back together.

No other feature and no file of `src/core` or `src/main` changes, except types that name an evals repository. Another builder is in `src/features/feedback`.

Tests to run: `test/features/evals` (in parts, at most 40 files at a time), `test/evals*.test.ts`, `test/contract`, `test/contract-golden.test.ts`, `test/features/registry.test.ts`, `test/sqlite*.test.ts`.

## Slices 2 to 5: what they share

- **Nothing is set from outside.** `setRunStarter`, `setReportDeps`, `setReportHub`, `setLabelDeps`, `setServerParallel` and the texts for "cannot be done from here" go, each in the slice that owns it. Turn tools read `ctx.features.evals.<part>`, routes, external tools and commands `deps.features.evals.<part>` or `ctx.features.evals.<part>`.
- **The one store of before is still there for who has not moved**: `store.evals` (`SqliteEvals`) gives today's method names over the nine repositories, and `ports/store.ts` the old type names. New code uses neither. Each slice moves the callers and the tests of its part to the repositories and the types of `domain/model/`; slice 6 deletes both. A test that spies on `store.evals` must spy on the repository the new code asks, or its "not called" checks nothing.
- **One module per part**, `src/features/evals/<part>.module.ts` (today `eval-runs` and `eval-reports`), joined by `evalsModule` in `index.ts`, which `featureUseCases` calls once. `FeatureUseCases` gets `evals` by declaration merging. The timers and the start-up work stay in the `onStart` slot of `index.ts`, as adapters that only ask use cases.
- **Shared files**: `adapters/in/mcp/team-tools.ts`, `adapters/in/http/route.ts`, `adapters/in/cli/cli.ts` and `adapters/in/mcp/mcp.ts` hold entry points of every part. Each slice takes its own out into the files the plan names and deletes only those; the rest stays for the slice that owns it. Schemas, texts, their order in the tool list, the gate's terms (`eval_read(Op)`) and the order of checks do not change.
- A refusal is a `DomainError` in `domain/errors/`, with today's text and the kind that gives today's HTTP status: `POST /api/evals/reports` answers 400 for everything it refuses, also an unknown target. "Not there" on a read is `null` from the query, and the route answers today's body.
- **Held out** ([ADR 0167](../../decisions/0167-evals-holdout-outside-checkout.md)): one rule in `domain/model/held-out.ts`, given the chain of a task and the suite of each run named in it. Every query that shows a task's text asks it. Slice 2 makes it.

## E9 slice 2: runs and judging

After slice 1. Check first that `src/features/evals/ports/out/eval-run.repository.ts` exists; if not, you are on a wrong base: stop and say so.

1. **Rules, pure, in `domain/model/`.** `run-plan.ts`: the checks of a start (suite, trials, budget), which cases a suite takes, trials per case, the owner's folder. `run-summary.ts`: today's `summary.ts`. `run-end.ts`: the two messages of `app/run-end.ts`. `judge-sample.ts`: `pickSample`, the stale pairs, `judgeable`, the caps. `eval-item.ts`: `parseItemRef`, building the item from parts already read, `isLabeller`, the two agent ids. `task-trace.ts`: the cutting and paging of `app/trace.ts`, given the steps. `calibration.ts` gets `calibrationRows` and the two lookups of `app/labels.ts`, given labels and judged items; slice 4 uses them too.
2. **Ports in `ports/out/`, one class each in `adapters/out/`.**
   - `EvalVersionGateway` (`version`, `changedFiles`, `casesAt`): `GitEvalVersionGateway`.
   - `TrialWorkspaceGateway` (`create`, `cleanup`, and `workdirOf(task)`, the worktree the trial's agent worked in): `GitTrialWorkspaceGateway`.
   - `CheckCommandGateway.run(command, cwd)`: `ShellCheckCommandGateway`. It only runs; the gate is asked in the use case, for `evals:check` and with today's action, before every command.
   - `CaseRepository.all(plugins)`, `RubricRepository`, `ProfileRepository`: the `Fs...` classes, read fresh on each call as now.
   - `RunProcessGateway` (`pid`, `host`, `alive(pid)`): `NodeRunProcessGateway`.
   `ports/runner.ts` goes. Tasks are asked through `CreateTaskPort`, `WaitForTaskPort` and `CancelTaskPort`.
3. **`EvalRunRegistry`**, `commands/start-eval-run/eval-run.registry.ts`: the runs this process works on, each with whether it was cancelled and the task of its trial in flight. It holds state and does nothing. `docs/standards/components.md` says a registry lives only in `engine/`: add the written exception there (evals is the one feature that runs work of its own beyond a call), naming this class, and the same exception by name in the layer test if it checks this. Every run of the process is in it, whoever started it: `cancel_eval_run` still refuses a run its caller did not start.
4. **Use cases**, each with its port, command or query and a unit test in `test/core/evals/`:
   - `start-eval-run`: target, who, suite, trials, budget, ref, and the thread to tell. Writes the run's row, and its wait when there is a thread, before the first `await`, then answers `{ runId, done }`; the loop over the trials goes on behind `done`, which never rejects. An error part way keeps what was spent on the row.
   - `run-trial`: one trial, today's `runTrial`, with its checks and grades.
   - `await-eval-task`: waits for a task until it is final or the time is over, then cancels it if it is not; answers the state, result and cost it saw before that. `run-trial` and `judge-item` share it.
   - `judge-item`, `judge-sample`: today's order of checks, cache keys, caps and parallel limit. The limit is a constructor value from `main`: the server's `parallel`, else 4.
   - `tell-run-end`: takes the wait and queues the message in one `UnitOfWork`, then publishes.
   - `cancel-eval-run`: today's four refusals in today's order, then marks the run and cancels the task in flight without waiting for it.
   - `recover-eval-runs`: marks this host's dead runs as interrupted, then tells the starter of every wait left. A run that is in the registry is left alone.
   - queries: `get-eval-run` (with the calibration of its judges, totals only for a held-out run when asked for an agent or an outside session, all of it for the page and the command, as today), `list-eval-runs`, `count-live-runs` (what a restart waits for), `get-eval-item`, `get-task-trace`.
5. **Entry points**: `run_eval`, `cancel_eval_run`, `get_eval_run`, `list_eval_runs`, `get_task_trace` and `get_eval_item` of a turn to `adapters/in/turn/` (`run.tools.ts`, `item.tools.ts`), and the gate's `eval_check` action to `eval-check.tool.ts`; the external ones to `adapters/in/mcp/`, one file each; the two routes of runs; the commands `run`, `runs`, `show`, `judge`, with what of `app/render.ts` they print. `adapters/out/system/` goes as far as nothing else needs it. The command waits for `done` and keeps its exit codes.

Leave `app/{reports,findings,proposals,signals,scorecard,view,self-measures,task-sample}.ts` and their entry points: another builder is in the first three.

Tests to run: `test/core/evals`, the files of `test/features/evals` about runs, runner, judge, sample, item, trace, recover, restart, holdout and cases, `test/contract`, `test/contract-golden.test.ts`, `test/features/registry.test.ts`, `test/chain/golden.test.ts`.

## E9 slice 3: reports, findings, proposals

After slice 1. Check first that `src/features/evals/ports/out/report.repository.ts` exists; if not, you are on a wrong base: stop and say so.

1. **Rules, pure, in `domain/model/`.** `report.ts`: which report starts an investigation (its kind, or a second one in the week), who hears the verdict by message, the message, when a verdict takes a severity, a new report's fields. `investigation.ts`: `investigationInput`, the budget, the investigator's id. `report-view.ts`: `ReportView`. `proposal.ts`: who leads a target, the fields a prepared batch gets, its hash, the input of a lead's task. `case-changes.ts`: the name checks and `pinCaseChanges`, given what git said. `landing-task.ts`: the landing's id, its text letter for letter, its budget. Reading a call's arguments (`parse...`) stays in the adapters.
2. **Port**: `CaseBranchGateway` (`changes(branch)`, `contentError(commit, path)`), `GitCaseBranchGateway`.
3. **Use cases**, each with its port, command or query and a unit test in `test/core/evals/`:
   - query `find-target`: an agent id or `team:<id>` gives `{ target, lead }`, or `null` when it does not load. The lead of an agent in no team is `ops`.
   - `open-report`: today's order: the limit of three per task when an agent files it, the target, each task and whether a trial made it, the reporter's own task, an investigation that runs already, then the kind and the week. Answers the report, the outcome and why an investigation that was due did not start.
   - `start-investigation`: one task for `eval-lead`, created as `human` through `ApplyTaskChangesPort` in one `UnitOfWork`, then published. The comment that says why it is not `create-task` stays.
   - `close-report`: closes every report of the investigation, then tells each agent that reported, in its thread, each in its own transaction as now.
   - `record-finding`, `conclude-eval-run`.
   - query `prepare-proposals`, asked before the gate: every check of `prepareProposeChange` in its order, with the rejected batches from `ListRejectedApprovalsPort`.
   - `propose-changes`, after the gate's allow: writes the proposals and answers the task changes for the turn to queue; it creates no task itself. It gets the ids of tasks made earlier in the turn and the facts the budget needs as data, not as functions. A batch that was not prepared is a bug and throws.
   - queries: `list-reports`, `get-report`, `list-findings`.
4. **Entry points**: `report_behaviour`, `list_reports`, `close_report`, `record_finding`, `list_findings`, `conclude_run` and `propose_change` of a turn to `adapters/in/turn/` (`report.tools.ts`, `finding.tools.ts`, `proposal.tools.ts`); `report_behaviour` and `list_reports` of outside sessions to `adapters/in/mcp/`, one file each; the three routes and the commands `report` and `reports`, one file each.
   The agent's subscription to an investigation (`report_behaviour` from outside) stays a second call, as now.

`app/signals.ts` and `adapters/in/timer/signal-check.ts` stay for slice 5, but call `open-report` instead of `openReport`. Leave everything about runs, judging, items, traces, labels and scorecards: another builder is in the first four.

Tests to run: `test/core/evals`, the files of `test/features/evals` about reports, findings, proposals, landing, signals, the two dry runs and team reads, `test/contract`, `test/contract-golden.test.ts`, `test/features/registry.test.ts`, `test/chain/golden.test.ts`.

## E9 slice 4: labels and labelling

After slice 2. Check first that `src/features/evals/domain/model/held-out.ts` and `src/features/evals/eval-runs.module.ts` exist; if not, you are on a wrong base: stop and say so.

1. **Rules, pure, in `domain/model/`.** `label-queue.ts`: which judged items wait for the human, when a rating disagrees, their order, and the summary the evals team reads (`labelQueueView`). `labelling-item.ts`: today's `domain/labelling.ts` with what `app/labelling.ts` adds to it (whose items are left out, the counts, which are dispatchable and in which order). `label-job.ts` gets the next step of a job whose task ended or asked: wait, retry, or fail with which text (today's order: a human's label, one retry only, a changed rubric), the number of the next attempt, and what today's labelling may still come to, given the jobs and their tasks. `label-evidence.ts`: whether a piece of evidence holds, given the item, the tasks under it and the number of steps of each.
2. **Use cases**, each with its port, command or query and a unit test in `test/core/evals/`:
   - `record-label`: the label of a person, for the route and the command.
   - `start-labelling-task`: the labeller's task and its job, the job before it marked as retried, in one `UnitOfWork`; then it publishes. Made through `ApplyTaskChangesPort`, as an investigation is. The workspace rule (`workspaceFor`) is here, through the `Workspace` port.
   - `dispatch-labelling`: one round at the time it is given: today's `labellingTick`, retries also with the switch off.
   - `label-item`: one named item now, a trial or not: today's refusals in today's order.
   - `submit-label`: checks the answer, then writes the label and ends its job in one `UnitOfWork`; an answer at an older version of the rubric never replaces a label at the current one. A trial records nothing.
   - `change-labelling-settings`.
   - queries: `check-label-answer` (what `submit_label` asks before the gate, the same checks the command repeats), `get-label-item` (what `get_label_item` answers, and why not), `list-label-queue`, `count-label-queue` (no rating is read), `get-label-queue-summary`, `get-calibration`, `list-labelling-items`.
   The branch a task's agent worked on comes from a port, not from `adapters/out/git`.
3. **Entry points**: `get_label_item`, `submit_label`, `list_label_queue` and `get_calibration` of a turn to `adapters/in/turn/label.tools.ts`; the six routes of labels, labelling and calibration; the commands `label`, `calibration` and `labelling` (list, on, off, run), one file each, with what of `app/render.ts` they print. `adapters/in/timer/labelling.ts` keeps the clock and the line it logs, and asks `dispatch-labelling`. `setLabelDeps` and `adapters/out/fs/label-deps.ts` go.

Tests to run: `test/core/evals`, the files of `test/features/evals` about labels, labelling, the dispatcher, calibration and the label tools, `test/contract`, `test/contract-golden.test.ts`, `test/features/registry.test.ts`, `test/chain/golden.test.ts`.

## E9 slice 5: scorecards, self measures, signals

After slices 2 and 3. Check first that `src/features/evals/domain/model/held-out.ts` and `src/features/evals/queries/find-target/find-target.query.ts` exist; if not, you are on a wrong base: stop and say so.

1. **Rules, pure, in `domain/model/`.** `scorecard.ts` gets `buildScorecard` and the arithmetic of `app/scorecard.ts` (split the weeks and the tiles into files of their own if it passes 250 lines); `scorecard-targets.ts` the targets of a request and the profile each uses, with `profileErrors`; `since.ts` `parseSince`; `signal.ts` `findSignals` and its limits; `task-sample.ts` `pickSignalTasks`; `eval-role.ts` what is left of `app/field.ts`.
2. **Ports**: `TargetHistoryReader` in place of `VersionSource`: `commits(dir, since)` at once, and `commitsOf(dirs, since)` with async `git log` calls, at most 8 together ([ADR 0171](../../decisions/0171-cheaper-eval-reads.md)); `GitTargetHistoryReader`.
3. **Use cases**, each with its port, command or query and a unit test in `test/core/evals/`:
   - query `read-target-histories`: async, the commits of every target a request names; refuses a bad bucket or an unknown target.
   - query `get-scorecards`: at once, since a turn's tool cannot wait. It takes the histories when the caller read them before, as the route does, else it reads them itself. Calibration and the eval tasks are read once, not per target.
   - query `get-self-measures`, `sample-signal-tasks` (through `find-target`).
   - command `check-signals`, at the time it is given: reads, finds, and opens a report per signal not seen in seven days through `OpenReportPort`. At most three investigations a day start from it, counted from the stored reports: past that the report is stored `open` and its investigation is not started. `OpenReportCommand` gets a field for that, whether an investigation may start, instead of a function given from outside; the text of the refusal stays.
4. **Entry points**: `get_scorecard`, `get_self_measures` and `sample_tasks` of a turn to `adapters/in/turn/scorecard.tools.ts`; the route of scorecards; the commands `scorecard` and `self`, with what of `app/render.ts` they print. `adapters/in/timer/signal-check.ts` keeps the clock, the day it saw last and the line it logs.

Tests to run: `test/core/evals`, the files of `test/features/evals` about scorecards, self measures, signals, profiles and samples of tasks, `test/contract`, `test/contract-golden.test.ts`, `test/features/registry.test.ts`, `test/chain/golden.test.ts`.

## E9 slice 6: what is left, and the store goes

After slices 4 and 5. Check first that `src/features/evals/app` is empty or gone but for what the earlier slices left, and that `src/features/evals/commands/check-signals` exists; if not, you are on a wrong base: stop and say so.

1. **Evals is closed.** `SqliteEvals`, its file `adapters/out/sqlite/sqlite.ts`, `ports/store.ts` and the field `evals` of the store are gone; what gives the nine classes goes to `sqlite-evals.repository.ts`. `app/`, `adapters/in/mcp/team-tools.ts`, `adapters/in/http/route.ts` and `adapters/in/cli/cli.ts` are gone or only join the files of the parts; the folders of `domain/` and `ports/` hold no loose file; nothing outside imports the feature's insides. The list of tools keeps its order.
2. **No tool, route, timer or command of any feature takes the store.** What still does: the `facts` of `register_plugin` (`src/features/plugins/adapters/in/turn/plugin.tools.ts`), which reads task events: a query `list-landed-checkouts` in plugins, with the rule that is there now. The slots `holdsTask` and `context` of `features/types.ts`, and `WorkflowKindDeps`, get the use cases or the reader they need, not the store.
3. **`ctx.store` goes** from `ToolCallContext`, with `FeatureToolRepositories`; what the chain's own steps still read comes as the ports they use. `RunToolCallDeps` and the agentbus server shrink the same way.
4. **`FeatureDeps` loses** `store`, `cancels`, `worktreesDir`, `parallel`, `memoryRoot`, `ids`, `gate` and `workspace`, each as soon as no entry point reads it, and so do `RouteEnv` and `AppDeps`. An entry point takes `Pick<FeatureDeps, ...>` of what it uses.
5. **`Transactional` goes** from the features: they use the `UnitOfWork`. Where the core still has it, only its own adapter may.

If a point needs a decision this text does not give, leave it, say so, and go on with the next.

Tests to run: `test/features`, in parts, `test/core/engine`, `test/chain`, `test/contract`, `test/contract-golden.test.ts`, `test/server*.test.ts`, `test/stack.test.ts`, `test/cli*.test.ts`.

## Wiring slices 2 and 3

Two tasks side by side, after points 1 to 4 of slice 2 and 1 to 3 of slice 3. Check first that `src/features/evals/commands/tell-run-end/` and `src/features/evals/commands/open-report/` both exist; if not, you are on a wrong base: stop and say so.

For both:
- One commit per step, green at each. The feature's `index.ts` (or a module file beside it if it grows long) builds each use case once per process from `FeatureDeps`, as `src/features/feedback/index.ts` and `src/features/memory/index.ts` do. Add yours as one block and do not reorder what is there.
- In shared files (`index.ts`, `mcp.ts`, `route.ts`, `cli.ts`, `team-tools.ts`) take out only your own parts and do not reformat the rest.
- A turn tool maps a `DomainError` to `error: <text>` and lets any other error through.
- The tests of the old functions move to the use cases: every case stays covered, no expectation weakened. A test file whose every case already exists in `test/core/evals/` may go; name it.
- Behaviour stays exactly: texts, order of checks, transactions, what a failure does. No golden file touched, no casts, no `any`.
- Tests: the list of your slice, plus `test/features/evals`, `web/test/seed-evals.test.ts` and `test/layers.test.ts`. Typecheck with `pnpm typecheck` (both halves). Not `test/gate-trace-golden*` or `test/gate-trace-cost.test.ts`.

### Wiring A: runs and judging (slice 2, point 5)

1. **Module**, with the one `EvalRunRegistry`. The judge's parallel limit is the server's `parallel`, else 4.
2. **Turn tools**: `run.tools.ts`, `item.tools.ts`, `eval-check.tool.ts` in `adapters/in/turn/`. `get-eval-item` returns the item untrimmed, so the tool trims it as today; `get-task-trace` answers `null` for an unknown task, so the tool writes `error: no task <id>`. The held-out rule stays where an agent asks; the judge still reads held-out trials.
3. **External tools, the two routes of runs, server start and restart** (`recover-eval-runs`, `count-live-runs`).
4. **Commands** `run`, `runs`, `show`, `judge`, one file each, with their printing; exit codes and output unchanged.
5. **Delete** what nothing calls any more: `app/{runner,run-end,judge,sample,item,trace,recover,service,check-action,field}.ts` as far as possible, `ports/runner.ts`, the system adapters, `setRunStarter`. What labels (slice 4) or scorecards (slice 5) still need stays; list it with who needs it. `get_label_item` still numbers trace steps through the old code.

Leave everything of wiring B.

### Wiring B: reports, findings, proposals (slice 3, point 4)

1. **Module.**
2. **Turn tools**: `report.tools.ts`, `finding.tools.ts`, `proposal.tools.ts` in `adapters/in/turn/`, with the reading of their arguments (`parse...`) in the adapter. The "cannot be filed from here" and "not in a task" checks stay in the tool. `propose-changes` takes the ids of tasks made earlier in the turn and the budget facts as data.
3. **External tools, the three report routes, the commands `report` and `reports`**, one file each.
4. **The signal check**: `app/signals.ts` and `adapters/in/timer/signal-check.ts` call `open-report`; when the day's cap is reached they pass `investigationRefusal` with today's text. The rest of both files stays for slice 5.
5. **Delete** `app/{reports,findings,proposals}.ts`, `setReportHub`, `setReportDeps`, `currentReportHub` and whatever nothing calls any more. Without a hub the old `close_report` stored the verdict and delivered nothing; the use case always delivers, which is right on a server. Say where an entry point without a server reaches it.

Leave everything of wiring A, `run-tool.ts` included.

## Slices 4 and 5 in parts

Each slice is two tasks. **4a and 5a**, side by side: points 1 and 2 of slice 4; points 1 to 3 of slice 5. The rules, the ports, the use cases and their unit tests, with nothing wired: the old code keeps running, and no entry point, `index.ts` or module changes. A rule that moves to `domain/model/` may leave the old file re-exporting it, so that there is one copy. **4b and 5b**, after both are merged: the module part, the entry points, and the deletion of the old code with its tests moved.

For all four:
- One commit per point or smaller, green at each: commit early, a turn ends after 15 minutes. If the budget will not reach the end, stop at a commit and list what is left.
- Behaviour stays exactly: texts, order of checks, transactions, what a failure does. No golden file touched, no casts, no `any`.
- Unit tests go in `test/core/evals/`, over the typed fakes of `fakes.ts` there; add fakes of yours in a new file (`label-fakes.ts`, `scorecard-fakes.ts`), since the other task edits the same folder.
- Several tools may share the action kind `eval_read`: a tool is found and run by its name, the kind only gives the gate's term.
- Typecheck with `pnpm typecheck` (both halves). Not `test/gate-trace-golden*` or `test/gate-trace-cost.test.ts`.
- 5a: `since.ts` and `eval-role.ts` are partly there from the wiring; `find-target` exists; `OpenReportCommand` already takes the refusal as `investigationRefusal`, keep that. `buildScorecard` uses a copy of the week calculation that `domain/model/iso-week.ts` has: use that one.

### 4b: wiring labels and labelling

Check first that `src/features/evals/commands/dispatch-labelling/` and `src/features/evals/eval-reports.module.ts` exist; if not, you are on a wrong base: stop and say so. "For both" of "Wiring slices 2 and 3" holds here too.

1. **Module**: `eval-labels.module.ts` beside the other two, joined by `evalsModule` as `features.evals.{labels,labelling}`. No use case is built twice: what another part already builds (`getEvalItem`) is handed over by `evalsModule`, not made again.
2. **Turn tools**: `adapters/in/turn/label.tools.ts` with `get_label_item`, `submit_label`, `list_label_queue` and `get_calibration`. `prepare` asks `check-label-answer` or `get-label-item`, and a `DomainError` there is the refusal; `execute` maps it to `error: <text>`. What `submit_label` answers stays word for word. The order of the tools in the list does not change.
3. **Routes and commands**: the six routes of labels, labelling and calibration; the commands `label`, `calibration` and `labelling` (list, on, off, run), one file each, flags from `flags.cli.ts`. A refusal keeps today's status, body, text and exit code.
4. **Timer**: `adapters/in/timer/labelling.ts` keeps the clock, the first round at the start and the line it logs, and asks `dispatch-labelling`.
5. **Delete** `setLabelDeps`, `label-tools.ts`, `label-deps.ts`, `app/{labels,labelling}.ts`, the re-exporting `domain/model/labelling.ts`, and of `app/{item,trace}.ts` what nothing calls any more. If scorecards or self measures (slice 5) still need one of these, leave only that and name it.
6. The use cases of 4a have these gaps to check while you wire: the dispatcher's rubric lookup reads files again for each job; that is fine, but say so if a test counted reads.

Leave `app/{runner,run-end,judge,sample,service}.ts`, `ports/runner.ts` and the system adapters, and everything of scorecards, signals and self measures.

### 5b: wiring scorecards, self measures and signals

After 4b. Check first that `src/features/evals/commands/check-signals/` and `src/features/evals/eval-labels.module.ts` exist; if not, you are on a wrong base: stop and say so. "For both" of "Wiring slices 2 and 3" holds here too.

1. **Module**: `eval-scorecards.module.ts`, joined by `evalsModule` as `features.evals.scorecards`. `findTarget` and `openReport` are handed over from the reports part, not built again. The cases come from the one `FsCaseRepository`.
2. **Turn tools**: `adapters/in/turn/scorecard.tools.ts` with `get_scorecard`, `sample_tasks` and `get_self_measures`. `EVALS_TEAM_TOOLS` and its slices go; the order of the tools in the list does not change.
3. **Route and commands**: the scorecards route reads the histories first and hands them to `get-scorecards`; `scorecard` and `self` are one file each, with their printing. Statuses, bodies, texts and exit codes unchanged. What the profile errors of `pnpm cli evals` print stays too.
4. **Timer**: `adapters/in/timer/signal-check.ts` keeps the clock, the day it saw last and the line it logs, and asks `check-signals`.
5. **The specs of the frontmatter and the facts** (`app/field.ts`) go to `domain/model/`, as `src/features/feedback/domain/model/handles-feedback.ts` has its own, with the types from where that file takes them.
6. **Delete** `app/{scorecard,signals,task-sample,view,profiles,self-measures,render,field}.ts`, `ports/versions.ts`, `adapters/out/git/git-versions.ts`, `adapters/out/fs/scorecards.ts` and what nothing calls any more; `app/` should be empty. The tests that spy on `store.evals` (`scorecard.test.ts`, `signals.test.ts`) spy on the repository or reader the new code asks. `scripts/storage-bench.ts` imports `SCORECARD_FACTS_SQL` from `sqlite.ts`: take it from the reader that runs it.

### Old runner code (after wiring A)

Nothing reaches it any more but tests and two reads. Delete `app/{runner,run-end,judge,sample,service}.ts`, `ports/runner.ts` and `adapters/out/system/{runner-ports,service}.ts`. Before that: `team-tools.ts` and `cli.ts` take the cases for the self measures from `FsCaseRepository` instead of `loadAllCases`; `adapters/out/git/{cases-at,eval-git,workspaces}.ts` take their types from `ports/out` or `domain/model`. The tests `runner`, `runner-judge`, `runner-service`, `sample`, `service`, `service-wiring` and what `external.test.ts` still takes from the old code move to the use cases: every case stays covered, no expectation weakened; a file whose every case already exists in `test/core/evals/` may go, with a table of old case to new case in your report. Labels and scorecards are other tasks' work: leave `app/{item,trace,labels,labelling,field,view,scorecard,signals,self-measures,task-sample,profiles,render}.ts`.
