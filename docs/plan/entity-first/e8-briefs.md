# E8 briefs

What each builder task of E8 gets. A task does only the points it names; the others belong to another task. Design and file list: [e8-features.md](e8-features.md).

## Every task

Read `docs/standards/{README,layout,components,patterns}.md` (binding) and `docs/plan/entity-first/e8-features.md`. For the shape of finished work look at `src/core/question`, `src/core/engine/question-tools`, `src/adapters/in/{http,cli,mcp}/question` and `src/main/question.module.ts`. The design is decided (ADR 0206): do not resize it. No behaviour change, no golden file touched, no casts, no `any`. **One commit per point, in this order**, each with its tests green; the runner stops a turn after 15 minutes, so commit early. If time runs short, stop at a committed point and list what is left. Tests use the real use case over small typed fakes that implement the port. If you find a real choice this text does not settle, ask one short question rather than guess.

A feature's module gets the ports of other entities from `main`: the use cases are built once, in `task-lifecycle.module.ts`, `task.module.ts` and the others, and `FeatureUseCasesDeps` in `src/main/features.ts` gains a field for each port the module asks for, filled where `featureUseCases` is called (`stack.ts`, `cli-main.ts`, `test/support/*`). Do not build a use case of another entity a second time, and do not take the store where a port exists. In those shared files keep edits small: another builder may be in them.

Do not run `pnpm check`, `test/gate-trace-golden*` or `test/gate-trace-cost.test.ts` (slow; they run elsewhere). Run at most 40 test files at a time. At the end run typecheck, `pnpm lint --diagnostic-level=error` and `test/layers.test.ts`. The lists `test/layers-legacy.json` and `test/layers-old-names.json` may only shrink.

Report per point: done or not, commit, small differences you accepted, and which edited tests you did not run. If a test already fails on your base, say so and go on: do not call `report_behaviour` for it, it starts a paid investigation.

## E8 slice 1: `core/workflow`

Check first that `src/core/workflow/domain/model/workflow-listing.ts` and `src/main/feature-list.ts` exist; if not, you are on a wrong base: stop and say so.

1. **The rules of a run and of a loop are domain.**
   - `src/core/app/queries/verification-loop-runs.ts` goes to `src/core/workflow/domain/model/loop-run.ts` (split the verdict, `parseVerdict`, `findingKey` and their types, into `loop-verdict.ts`). `loopRuns` no longer takes the task repository: the rule gets one run and its children. `LoopRunView` and `VerificationLoopView` keep their shape; the page imports them through `src/contract`.
   - `WorkflowRunView` becomes the domain type `WorkflowRun` in `domain/model/workflow-run.ts`, same fields, with the pure rules of `RunReader` beside it: whether a task is a step of its parent, which task is the run, and `stepOf` given the task's children.
2. **The kinds other features add** are read through an out port, `WorkflowKindReader` in `core/workflow/ports/out/`: `view?(workflow, runs): unknown` and `runStep?(workflow, task): KindRunStep | undefined`. `KindRunStep` is a domain type. The feature slot `workflowKinds` (`features/types.ts`) becomes a function per kind that gets `{ store, agentsDir }` and returns a `WorkflowKindReader`; the plans feature gives `adaptive`. The core's own kind, `verification-loop`, needs no port: the queries below use the domain rules. `src/core/app/workflows/` goes.
3. **The queries.** `RunReader` and its file go.
   - `find-run-steps`: `FindRunStepsQuery(runs: {name, task}[], listing?)` gives the step of each open task by task id. It reads the workflow listing only when `runs` is not empty and no listing came with the query, and each workflow once.
   - `annotate-tasks`: tasks in, the same tasks with `workflow` and `step` out. It calls `find-run-steps` through its in port.
   - `list-thread-workflows`: what `threadFields` gives.
   - `list-workflows`: the listing with `runs` and `running` of each.
   - `find-workflow`: everything `GET /api/workflows/:name` shows: entry, its errors, body, steps, runs, `kindView`. Unknown name: `WorkflowNotFoundError` (`not_found`, text `no workflow '<name>'` as today). A broken folder keeps its errors and has no body, steps or `kindView`.
   - `read-workflow`: what `readWorkflow` in `src/features/workflows/app/tool.ts` does, given the agent's attached workflows.
   Unit tests for each in `test/core/workflow/`, moved from `test/workflow-runs.test.ts` and `test/verification-loop.test.ts` where they test these rules.
4. **Tasks are asked through their in ports.** The queries of point 3 take the task repository as an inline type (`{ children(id): Task[] }`), which slips past the rule in [patterns.md](../../standards/patterns.md#calling-another-entity). They ask `ListSubtasksPort` and a new query of the task entity, `list-workflow-tasks`: every task whose input names a workflow, newest first, each with its parent or `null`. `runTasks` then takes those pairs and no `get` function. Fakes implement the ports.
5. **The entry points.** `src/main/workflow.module.ts` builds the queries once. The task, thread and message routes ask `annotateTasks` and `listThreadWorkflows` instead of a `reader()`. `src/features/workflows/adapters/in/{http,cli}` go to `src/adapters/in/{http,cli}/workflow/`, one file per route and command. `read_workflow` goes to `src/core/engine/workflow-tools/` in the shape of `question-tools`. `src/features/workflows/index.ts` stays as the entry in the feature list, as `src/features/questions/index.ts` does. The `workflows` field that holds the `WorkflowRepository` in `EntityDeps` stays for the plans feature; the new use cases get a field of their own beside it.

6. **One command to record an event on a task.** Plans, plugins and feedback append events to a task through its repository. `src/core/task/commands/record-task-event/` with `RecordTaskEventPort` does that one thing: synchronous, usable inside a caller's transaction, publishing nothing the repository does not announce already. `task-lifecycle.module.ts` builds it. Nothing calls it yet.

Another task changes `src/features/memory`. Leave `src/features/{memory,feedback,plugins,evals}` alone, except evals' import of `parseVerdict` and what the slot of point 2 needs in `src/features/plans`.

Tests to run: `test/core/workflow`, `test/workflow*.test.ts`, `test/verification-loop.test.ts`, `test/adaptive*.test.ts`, `test/plan*.test.ts`, `test/features/{workflows,plans,tasks}*.test.ts`, `test/tasks-route.test.ts`, `test/thread-summary.test.ts`, `test/server.test.ts`, `test/contract`, `test/features/registry.test.ts`.

## E8 slice 2: the memory feature

Check first that `src/features/memory/ports/out/topic.repository.ts` and `src/main/feature-list.ts` exist; if not, you are on a wrong base: stop and say so.

1. **Rules go to `src/features/memory/domain/model/`, pure.** `topic.ts` gets what `app/files.ts` has of notes (`noteText`, `addNote`, `matchingNotes`, `removeNote`, `legacyLines`), returning a new topic instead of changing one; `topic-name.ts` gets `LEGACY_TOPIC`, `checkTopic`, `sanitizeKey`, `memoryDir`; `memory-section.ts` the limits, guidance and rendering of `render.ts`, given topics already read; `agent-memory.ts` the view of `view.ts`; `note-view.ts` and `memory-import.ts` the types and pure parts of `notes.ts` and `import.ts`; `memory-overview.ts` the grouping of `overview.ts`. `noteId` needs the repository's `digest`: pass the function or the digest in.
   `scopeDir` and `projectKey` ask the disk, so `scopeDir(agentMemDir, repo, scope, create?)` becomes a method of `TopicRepository`.
2. **The adapters are classes.** `fs.ts` is `FsTopicRepository` in `fs-topic.repository.ts`; `claude-fs.ts` is `ClaudePersonalNotesReader` in `claude-personal-notes.reader.ts` (`projectsDir` read lazily from the environment, as now).
3. **Use cases**, each with its port, command or query and a unit test in `test/core/memory/` (the layer test accepts a use case's test only there):
   - commands: `remember-note`, `forget-note`, `propose-note-change`, `confirm-note-change`, `reject-note-change`, `import-notes` (with a dry run that only plans);
   - queries: `recall-topic`, `recall-personal-note`, `list-notes`, `find-note`, `list-note-changes`, `get-memory-overview`, `get-agent-memory`, `get-memory-section`, `get-personal-notes`.
   A refusal is a `DomainError` whose message is today's text; the tool puts `error: ` in front where the text has it now. `ChangeConflictError` is kind `conflict`. `remember` and `forget` stay synchronous between read and write. The project of a turn comes from `FindThreadTaskPort` and the agent's workspace, as `projectOf` does.
   Confirm and reject use the `UnitOfWork`, not `store.transaction`; a stale change is stored as `stale` and then refused, as now: the refusal must not roll the mark back.
4. **No state set from outside.** `bindMemoryFiles`, `bindClaudeNotes` and `loadOverview` go. `src/features/memory/index.ts` exports `memoryFeature({ topics, personalNotes })`, which `src/main/feature-list.ts` calls with the two adapters (the `context` and `agentView` slots need nothing else), and `memoryModule(deps)`, which `featureUseCases` in `src/main/features.ts` calls by hand. `FeatureUseCases` gets `memory` by declaration merging. Tools read `ctx.features.memory`; routes, external tools and commands `deps.features.memory` or `ctx.features.memory`.
5. **Entry points.** `app/tools.ts` goes to `adapters/in/turn/memory.tools.ts` with its schemas, texts and order; the route, external tools and CLI are one file per operation under `adapters/in/{http,mcp,cli}`, with no `try`/`catch` and no repository. `app/` is empty and gone at the end.

6. **What points 4 and 5 must take care of**, now that the use cases exist:
   - `ListNotesUseCase` takes the message queue as an inline type. Add a query `find-message` to `src/core/message` (`FindMessagePort`, the message or `null`), build it where the other message queries are built, and ask that port. Its inline `feedback` reader stays until feedback has moved.
   - `memory import` prints one line per agent as it goes, so a later failure leaves the earlier lines on screen. Keep that: plan every agent with `dryRun`, then import one agent at a time. Write a test where the second agent fails.
   - The route answers 409 for `ChangeConflictError` with the same body as now, through the shared error mapper.
   - Several commands throw a plain `Error` for an unknown agent today. Text and exit code stay.
   - `remember` and `forget` answer with today's exact texts, built in the tool: `already saved`, `saved to ... (n notes)`, `removed from ... (n notes left)`, and every refusal with `error: ` in front.

`scripts/seed-memory.ts` imports from `app/` too: give it the domain rules and the repository.

`src/features/feedback` reads and writes notes through memory's old functions (`review-step.ts`, `curate.ts`). Its own migration is a later slice: here, give it only what replaces each call (the domain rules, and `TopicRepository` or the use cases from `ctx.features.memory`), and keep its behaviour exactly.

Another task changes `src/core/workflow`, `src/core/app`, the workflow entry points and the task, thread and message routes: leave those.

Tests to run: `test/memory*.test.ts`, `test/cli-memory*.test.ts`, `test/agent-route-memory.test.ts`, `test/features/memory*`, `test/features/feedback*.test.ts`, `test/feedback*.test.ts`, `test/plugin-server-paths.test.ts`, `test/agent-details.test.ts`, `test/contract`, `test/contract-golden.test.ts`, `test/features/registry.test.ts`.

## E8 slice 3: plans

After slice 1. Check first that `src/core/task/ports/in/record-task-event.port.ts` exists; if not, you are on a wrong base: stop and say so.

1. **Rules go to `src/features/plans/domain/model/`, pure.** `plan-draft.ts` gets `PlanDraft`, `readDraft` and whether a draft equals the last revision (the `isDeepStrictEqual` in `tool.ts`); `plan-check.ts` gets `checkPlan`, `approvalFor`, `findCycle`; `plan-progress.ts` gets `stepStatuses`, `planView`, `stepAgent` and the view types, given the run's task and its children instead of the task repository. `src/contract` keeps exporting the same view types. The port is `ports/out/plan.repository.ts`.
2. **Use cases**, each with its port, command or query and a unit test in `test/features/plans/`:
   - `set-plan`: checks the draft and stores a version. Answers stored or unchanged, with the view. An invalid draft is an `InvalidPlanError` (kind `invalid`) that carries every problem.
   - `mark-plan-step` and `answer-plan`: the two halves of `update_plan`. Arguments the tool can check alone (both given, a wrong word) are refused in the tool, in today's order.
   - `get-plan`: the plan of an agent's run, for the tool.
   - `find-task-plan`: the plan of a task id for the route and the command, with settings when the workflow's folder loads and agents as written when it does not; `null` when there is none.
   Which task a call means (`runTask`) is one pure rule given the task chain from `FindTaskChainPort`. The event `plan.updated` is written through `RecordTaskEventPort`, after the plan, as now. Nothing here opens a transaction today: keep that.
3. **Entry points.** `app/tool.ts` goes to `adapters/in/turn/plan.tools.ts` with its schemas, texts and order; it reads `ctx.features.plans`. The route and the command become one file each and ask `findTaskPlan`. `planModule(deps)` in the feature's `index.ts` builds the use cases once; `featureUseCases` in `src/main/features.ts` calls it, and `FeatureUseCases` gets `plans` by declaration merging. `adaptive-kind.ts` becomes the `WorkflowKindReader` of `adaptive`, an adapter in `adapters/out/`. `app/` is gone at the end.

Leave `src/features/{memory,feedback,plugins,evals}` alone.

Tests to run: `test/features/plans*`, `test/adaptive*.test.ts`, `test/core/workflow`, `test/workflow*.test.ts`, `test/contract`, `test/contract-golden.test.ts`, `test/features/registry.test.ts`.

## E8 slice 4: project plugins

Check first that `src/core/task/ports/in/record-task-event.port.ts` exists; if not, you are on a wrong base: stop and say so.

1. **Domain and adapters.** `domain/*.ts` goes to `domain/model/` (`plugin.ts` split: the entry and its rules, the errors in `domain/errors/`). `brokenReason`, the manifest mismatch and `codeOffIds` become pure rules given what the reader found. `landing.ts` gets the rules of `land.ts`: which changed path may not land and why, and the order of the checks. Git goes behind `PluginLandingGateway` in `ports/out/`, implemented by `GitPluginLandingGateway`; every text stays. The core agents' ids (the overlap warning) come from a port too, not from a folder read in a deps builder.
2. **Use cases**, each with its port, command or query and a unit test in `test/features/plugins/`:
   - commands: `register-plugin`, `unregister-plugin`, `enable-plugin`, `disable-plugin`, `trust-plugin`, `untrust-plugin`, `land-plugin`;
   - queries: `list-registered-plugins`, `validate-plugin`, `get-plugin-format`, `scaffold-plugin`, `find-landing`, `list-loadable-roots`.
   `register-plugin` and `land-plugin` take the task they run for, when there is one, and record `plugin.registered` or `plugin.landed` on it through `RecordTaskEventPort`, after the act, as now. `unregister-plugin` cancels through the task's in ports in one `UnitOfWork`, then announces, then publishes, then writes the registry: today's order.
3. **The module.** `pluginModule(deps)` gives `{ getPluginFormat, scaffoldPlugin, registry }`, where `registry` holds the other use cases and is `null` on a server without a registry file; the tools then answer today's text. It is built once by `featureUseCases`, and `FeatureUseCases` gets `plugins` by declaration merging. `list-loadable-roots` is asked before the rest of the server exists: `main` builds it alone, and the module is given that same one.
4. **Entry points.** Tools of a turn go to `adapters/in/turn/plugin.tools.ts`, external tools to `adapters/in/mcp/`, one file per command under `adapters/in/cli/`, the route beside them; no `try`/`catch`, no use case built there. Trust stays reachable only from the CLI: `test/plugins-api.test.ts` holds that.
5. **The old way goes.** `core/engine/tool-call/plugins-env.ts`, `PluginsEnv` and `ctx.plugins` are removed with what only they needed (`serverRoot`, `pluginsFile`, `store` in `RunToolCallDeps` and in the agentbus server, as far as no other tool reads it). `taskContextOf` moves to a file of its own beside `tool-call-context.ts`. `app/` is gone at the end.

Leave `src/features/{memory,feedback,plans,evals}` alone.

Tests to run: `test/plugin*.test.ts`, `test/features/{plugins,land}*`, `test/core/engine`, `test/contract`, `test/contract-golden.test.ts`, `test/features/registry.test.ts`.

## E8 slice 5: feedback

After slice 2. Check first that `src/features/memory/adapters/in/turn/memory.tools.ts` and `src/core/task/ports/in/record-task-event.port.ts` exist; if not, you are on a wrong base: stop and say so.

1. **Rules and ports.**
   - `domain/model/` gets, pure: `feedback-draft.ts` (the checks and limits of a given feedback: `TEXT_MAX`, `text`, `categoriesOf`, rating and source, whether it asks for something), `triage-request.ts` (`triageInput`), `feedback-view.ts` (`app/view.ts`, given the feedback and its triage task's state instead of the store), `reaction-candidates.ts` (`candidatesAmong` and its limits), `reaction-prompt.ts` (the rubric, `buildPrompt`, `parseReading`), `note-review.ts` (the rubric, the prompt and the parser of the review), `proposed-note.ts` (`storedText`, `sameNote`, the limit of rejections, what an earlier review means for a new proposal). `handlesFeedback` goes to `domain/model/` as `claude-memory.ts` did in memory.
   - `ports/out/`: `reaction-reader.gateway.ts` and `note-reviewer.gateway.ts`; the two Claude adapters become classes named after them (`ClaudeReactionReaderGateway`, `ClaudeNoteReviewerGateway`).
   - Refusals are `DomainError`s in `domain/errors/` with today's texts and kinds.
2. **Use cases**, each with its port, command or query and a unit test in `test/core/feedback/`:
   - `give-feedback`: async, because it creates the triage task, outside the transaction that stores the feedback. A refusal of that task leaves the feedback `new`, as now.
   - `rate-subtask`, `record-reaction`, `amend-memory` (through memory's `RememberNotePort` and `ForgetNotePort`), `resolve-feedback`.
   - `confirm-reaction`: what `feedback confirm` does, through `give-feedback`.
   - `read-reactions`: never throws; claims a message before its call; the cap is reported once a day.
   - `review-note`: everything `review` in `review-step.ts` decides. It answers one of four things and knows nothing of the chain: nothing to say (the human is asked), refused with a text, granted, or unsure with the verdict to show on the card. The reviews under way are a private field of the use case. Every check keeps its place in the order, and a record and its grant stay in one transaction.
   - `change-reaction-settings`.
   - queries: `list-feedback`, `get-feedback`, `get-feedback-details` (what the curator reads), `find-triaged-feedback` (`triaged`, which the `prepare` step and `resolve-feedback` both need), `find-task-feedback` (what `taskView` shows), `get-reaction-settings` (with today's reads), `try-reaction-reader` (the dry run).
   Transactions are the `UnitOfWork`. Events on a task go through `RecordTaskEventPort`. Tasks, agents and approvals are asked through their in ports, never a repository and never an inline type of one. The cost of a review goes up the task's chain through `ChargeTaskPort`, which does what the loop over `chain` does now.
3. **The module, with nothing set from outside.** `setReactionReader`, `setNoteReviewer`, `defaultNoteReviewer` and the `onStart` go. `feedbackModule(deps)` takes the two gateways as optional: `serve` gives the Claude ones, other commands and tests give none or a fake. Without a reader, `POST /external/reactions` writes today's line to stderr and answers 202; without a reviewer, every note goes to the human. `featureUseCases` calls the module once, after memory's, and `FeatureUseCases` gets `feedback` by declaration merging. Only a started server may reach the `claude` command: write a test that the default is none.
4. **Entry points.** The tools of a turn go to `adapters/in/turn/feedback.tools.ts` and `rate-task.tool.ts`, the interceptor to `adapters/in/turn/note-review.step.ts` (it only turns the four answers into the chain's state), the external tools to `adapters/in/mcp/`, one file per route and per command. No `try`/`catch`, no repository. The dry run opens its database read-only and without migration, as now: `main` builds that use case for the command, so no file under `adapters/in/` imports an adapter of `adapters/out/`.
5. **No circle between memory and feedback.** Feedback depends on memory, so memory must not ask feedback. Memory declares what it needs as its own out port, `FeedbackOriginReader` in `src/features/memory/ports/out/` (the task and time of a feedback id), and `list-notes` takes that instead of its inline type. `SqliteFeedbackRepository` implements it too; `main` passes it.
6. `app/` is gone at the end, and nothing outside imports feedback's insides.

Leave `src/features/{plans,plugins,evals}` alone, except an evals import of a file you moved.

Tests to run: `test/feedback*.test.ts`, `test/features/feedback*`, `test/core/feedback`, `test/core/memory`, `test/memory-external.test.ts`, `test/chain/{golden,pep-coverage}.test.ts`, `test/gate.cases.ts`'s suite, `test/features/evals/feedback-hints.test.ts`, `test/contract`, `test/contract-golden.test.ts`, `test/features/registry.test.ts`.

## E8 fixes, part A: plans, workflows, plugins

From the standards review. Check first that `src/features/plugins/adapters/in/turn/plugin.tools.ts` exists; if not, you are on a wrong base: stop and say so. Every text, status and order of checks stays.

1. **Plans.**
   - `set-plan`, `answer-plan` and `mark-plan-step` write the plan and its event in one `UnitOfWork.run`.
   - The commands carry typed data. Reading the raw arguments (`readDraft` and its helpers, `depends_on`, a step's `status`) goes to `adapters/in/turn/plan.args.ts`. Where today's answer lists the problems of the draft's shape and of its rules together, it still does.
   - The new version is decided in the domain from the last one (`Plan.revise` or the like: version number, time, whether an approval carries over); `SqlitePlanRepository` only stores it. The time comes from `Clock`.
   - `plan.tools.ts` catches a `DomainError` only, and does not load the workflow: that is behind `get-plan`. An unreadable workflow folder keeps today's text.
   - The types of `plan.ts` are `readonly`. Each use case takes `Pick<PlanRepository, ...>` of what it calls. `AdaptiveWorkflowKindReader` becomes `SqliteAdaptiveWorkflowKindReader`.
2. **Workflows.**
   - `read-workflow` throws a `DomainError` per refusal and the tool writes `error: ...`; no `catch` that turns a bug into text.
   - In `workflow-listing.ts` no function takes a `load`: the caller reads the folders, or why one is broken, and passes that. Its types are `readonly`.
   - `ListSubtasksUseCase` is built once, in `task-lifecycle.module.ts`, and passed to `workflow.module.ts`. Look for any other use case built twice in `src/main` and do the same.
3. **Plugins.**
   - One `DomainError` per file in `domain/errors/`, one class per reason, in place of the nine in `PluginError`; each with today's text and kind. A common base class stays only if a caller catches it. The landing refusals get their own instead of `RefusedError`.
   - `scaffold-plugin.cli.ts` throws a `DomainError` for files that exist.
   - `specs.ts` has no kind in its name: its content goes to `plugin.args.ts`, or to a file named by the standard if that gets long.
   - `register_plugin`'s `facts` read a repository: a query `list-landed-checkouts` with the rule that is there now.
   - `plugin.ts` is `readonly`; `land-plugin` takes `Pick<PluginLandingGateway, ...>`. Enable, disable, trust and untrust read the registry once.

Leave `src/features/{memory,feedback,evals}` alone: others are in them.

Tests to run: `test/core/{plans,plugins,workflow}`, `test/features/{plans,plugins,workflows,land}*`, `test/plan*.test.ts`, `test/plugin*.test.ts`, `test/adaptive*.test.ts`, `test/workflow*.test.ts`, `test/verification-loop.test.ts`, `test/contract`, `test/contract-golden.test.ts`, `test/features/registry.test.ts`, `test/chain/golden.test.ts`.

## E8 fixes, part B: memory

After slice 5. Every text, status and order of checks stays.

1. **No function that reads is given to the domain**: `memory-overview.ts` (`notesFor`) and `note-view.ts` (`originOf`) get the notes and the origins already read.
2. **Entities.** `topic.ts` and `note-change.ts` are `readonly`. `NoteView` has camelCase fields; what the tools show in snake_case is a `...Response` in `adapters/in/mcp`. `SqliteNoteChangeRepository` makes no id and no time, `FsTopicRepository` has no default of `new Date()`: the use case passes them, from `IdGenerator` and `Clock`.
3. **Rules written once, in `domain/model/`**: whether a change is still pending (confirm and reject both have it), and what a proposed text may be (`propose-note-change`).
4. **Use cases built once**: `GetAgentMemoryUseCase` and `GetMemorySectionUseCase` in `index.ts`; the unused `getMemorySection` entry goes.
5. **Errors and edges**: `NoteNotFoundError` in place of `RefusedError` in `read-memory.tool.ts`; a `DomainError` for the unknown agent in `get-agent-memory.cli.ts`; `RejectNoteChangeRequest` with zod for the route, answering today's texts.

6. **Feedback, small**: `adapters/in/mcp/arguments.ts` refuses with a `DomainError` of feedback's own instead of `RefusedError`, with today's text and kind.

Tests to run: `test/core/memory`, `test/memory*.test.ts`, `test/cli-memory*.test.ts`, `test/agent-route-memory.test.ts`, `test/features/memory*`, `test/core/feedback`, `test/contract`, `test/contract-golden.test.ts`.

## E8 fixes, part C: feedback

Every text, status and order of checks stays.

1. **Entity.** `Feedback`, `FeedbackAction` and `NewFeedback` in `domain/model/feedback.ts` are `readonly`, their arrays too.
2. **Requests.** `GiveFeedbackRequest`, `ListFeedbackRequest` and `ReactionsRequest` in `adapters/in/http/`: a class with a private constructor, a static `parse` that throws `wrongShape(text)` and a `toCommand` or `toQuery`, as `src/adapters/in/http/task/list-tasks.request.ts` does. Every wrong body keeps its exact text, and the first thing wrong is the one named. The ratings and categories of a body are still checked by the use case, after the checks on the task.
3. **One repository per file**, in `ports/out/` and in `adapters/out/sqlite/`: feedback, reaction settings, reaction reads. Old comments and unused imports go.
4. **The view is made in one place.** Five use cases find the triage task and pass it to `feedbackView`. Give them one thing that does it, in the feature, named by the standards; if it is a use case, it has a port in `ports/in/` and is built once.

Leave `adapters/in/mcp/arguments.ts` and `src/features/{memory,plans,plugins,evals}` alone: others are in them.

Tests to run: `test/core/feedback`, `test/features/feedback*`, `test/feedback.test.ts`, `test/features/evals/feedback-hints.test.ts`, `test/contract`, `test/contract-golden.test.ts`, `test/features/registry.test.ts`, `test/layers.test.ts`.
