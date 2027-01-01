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
- **One module per part**, `src/main/evals/<part>.module.ts`, joined by `evalsModule` in `src/main/evals/evals.module.ts`, which `featureUseCases` calls once. `FeatureUseCases` gets `evals` by declaration merging. The timers and the start-up work stay in the `onStart` slot of `index.ts`, as adapters that only ask use cases.
- **Shared files**: `adapters/in/mcp/team-tools.ts`, `adapters/in/http/route.ts`, `adapters/in/cli/cli.ts` and `adapters/in/mcp/mcp.ts` hold entry points of every part. Each slice takes its own out into the files the plan names and deletes only those; the rest stays for the slice that owns it. Schemas, texts, their order in the tool list, the gate's terms (`eval_read(Op)`) and the order of checks do not change.
- A refusal is a `DomainError` in `domain/errors/`, with today's text and the kind that gives today's HTTP status: `POST /api/evals/reports` answers 400 for everything it refuses, also an unknown target. "Not there" on a read is `null` from the query, and the route answers today's body.
- **Held out** ([ADR 0167](../../decisions/0167-holdout-isolation.md)): one rule in `domain/model/held-out.ts`, given the chain of a task and the suite of each run named in it. Every query that shows a task's text asks it. Slice 2 makes it.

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
   - `tell-run-starter`: takes the wait and queues the message in one `UnitOfWork`, then publishes.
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

