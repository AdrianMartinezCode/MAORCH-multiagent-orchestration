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

