# E9: evals

The last feature, about 13,000 lines. Same method as [E8](e8-features.md), same rules for a task as in [e8-briefs.md](e8-briefs.md) ("Every task"). No behaviour change.

## The decisions that shape it

- **One feature, six parts.** `src/features/evals` stays one feature, with the folders the standard gives it. Its use cases are many, so each part has a module of its own in `src/main/evals/<part>.module.ts`, and the feature's `evalsModule` joins them: **runs**, **judging**, **labels**, **findings** (and proposals), **reports**, **scorecards**.
- **`EvalsStore` is six things.** One class of 1,254 lines over every table becomes `EvalRunRepository` (runs, results, waits), `LabelRepository`, `LabelJobRepository` (jobs and the settings of labelling), `FindingRepository`, `ProposalRepository`, `ReportRepository`, and three readers that cross entities: `ScorecardReader` (facts, sampled grades), `JudgedItemReader` (judged items, sample of tasks, cached verdicts), `EvalTaskReader` (trajectory, counts, rating, root requester). Each query stays as it is, letter for letter; the big shared SQL fragments go to one file beside the classes. No table and no migration changes.
- **A run lives in this process.** `EvalRunRegistry` holds what stops each run of this process. The standard keeps registries in `engine/`; evals is the one feature that runs work of its own beyond a call, so [components.md](../../standards/components.md) gets that exception, in writing, with this feature named.
- **Nothing is set from outside.** `setRunStarter`, `setReportDeps`, `setReportHub`, `setLabelDeps` and `setServerParallel` exist because a turn had no task service. With `ctx.features.evals` it has use cases. They go, and with them the texts for "no hub here", unless a command without a server still reaches one: then the module says so at build time.
- **A task evals make is an op the server applies itself** (an investigation, a labelling task, the landing of cases), never `create_task`: the gate check of `create_task` is async and would refuse the caller. That stays, through `ApplyTaskChangesPort`, and each has one command: `start-investigation`, `start-labelling-task`.
- **The timers stay adapters.** `adapters/in/timer/` holds the clock only: the labelling tick asks `dispatch-labelling`, the daily check asks `check-signals`.
- **Git, the shell, trial folders, case, rubric and profile files** stay behind out ports, each a class named after its technology: `GitEvalVersionGateway`, `GitTrialWorkspaceGateway`, `ShellCheckGateway`, `FsCaseRepository`, `FsRubricRepository`, `FsProfileRepository`. The gate is asked before a check's command runs, in the use case, not in the gateway.

## Where the files go

| Now | New |
| --- | --- |
| `domain/*.ts` | `domain/model/`, `LabelError`, `ScorecardsError` and the plain `Error`s a caller can cause to `domain/errors/` |
| record types and lists in `ports/store.ts` | `domain/model/{eval-run,eval-result,label,label-job,finding,proposal,report,scorecard-fact}.ts` |
| `app/runner.ts`, `app/service.ts`, `app/run-end.ts`, `app/recover.ts` | `commands/{start-eval-run,run-trial,cancel-eval-run,tell-run-starter,recover-eval-runs}`; choosing cases, the plan of trials, grading and the summary in `domain/model/`; `queries/{get-eval-run,list-eval-runs}` |
| `app/judge.ts`, `app/sample.ts` | `commands/{judge-item,judge-sample}`; `pickSample` in `domain/model/judge-sample.ts` |
| `app/labels.ts`, `app/labelling.ts`, `adapters/in/timer/labelling.ts` | `commands/{record-label,submit-label,dispatch-labelling,start-labelling-task,change-labelling-settings}`, `queries/{list-label-queue,count-label-queue,get-calibration,list-labelling-items,get-label-item}`; what an item's next step is (retry, give up, wait) in `domain/model/label-job.ts` |
| `app/findings.ts`, `app/proposals.ts` | `commands/{record-finding,conclude-eval-run,propose-changes}`, `queries/{list-findings,list-proposals}`; the checks of a proposal and who leads a target in `domain/model/proposal.ts` |
| `app/reports.ts`, `app/signals.ts`, `adapters/in/timer/signal-check.ts` | `commands/{open-report,close-report,start-investigation,check-signals}`, `queries/{list-reports,get-report}` |
| `app/{scorecard,view,self-measures,task-sample}.ts` | `queries/{get-scorecards,get-self-measures,sample-signal-tasks}`; the arithmetic in `domain/model/` |
| `app/{item,trace}.ts` | `queries/{get-eval-item,get-task-trace}`; what a held-out task may show in `domain/model/held-out.ts` |
| `app/render.ts` | `adapters/in/cli/*.cli.ts`, with the command that prints it |
| `app/field.ts`, `app/check-action.ts` | `domain/model/eval-role.ts`, `adapters/in/turn/eval-check.tool.ts` |
| `adapters/in/mcp/{team-tools,run-tool,item-tool,label-tools,reports}.ts` | `adapters/in/turn/<part>.tools.ts`, one file per part, one function per tool; `mcp.ts` stays for outside sessions, one file per tool |
| `adapters/in/http/route.ts`, `adapters/in/cli/cli.ts` | one file per route and per command |
| `adapters/out/system/*` | the wiring to `src/main/evals/`, the gateways to `adapters/out/{process,git}/` |

## Slices

| # | Slice | After |
| --- | --- | --- |
| 1 | The records to the domain, the repositories split, `store.evals` replaced by one field per repository | E8 |
| 2 | Runs and judging | 1 |
| 3 | Reports, findings and proposals | 1 |
| 4 | Labels and labelling | 2, which owns the judged item |
| 5 | Scorecards, self measures, signals | 3 |
| 6 | What is left of the entry points, `index.ts`, then `ctx.store`, `FeatureDeps` and `Transactional` go | all |

Each slice moves its own entry points: routes, commands, tools. Slices 2 and 3 run side by side, then 4 and 5.

## What a reviewer compares by hand

- **Held-out cases never leak**: an item, a trace, a queue or a finding of a held-out run, or of a task under it.
- A run's row exists before the first wait; an error part way keeps what was spent; a cancel stops the trial in flight and records the rest as skipped.
- A starter hears of its run's end once: the wait is taken in the transaction that queues the message. At server start every wait left is told its run was lost.
- A restart waits for the runs of this process, and only those.
- The judge's cache key, the number of judge tasks at once, and the cap on a sample.
- Labelling: one task per item at a time, one retry, the daily money counting the whole budget of what still runs, a human's label winning over everything, a changed rubric being a new item.
- A label and the end of its job are one transaction.
- Reports: who may file, three per task, which kinds start an investigation, the second report in a week, one investigation per target, three a day from the signal check.
- A proposal: approval for exactly those changes, the landing task of a case-only batch without asking ([ADR 0200](../../decisions/0200-case-changes-alone-need-no-approval.md)), and no second landing of one commit.
- The gate is asked before every shell command of a case.
