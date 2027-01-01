# E8 briefs

What each builder task of E8 gets. A task does only the points it names; the others belong to another task. Design and file list: [e8-features.md](e8-features.md).

## Every task

Read `docs/standards/{README,layout,components,patterns}.md` (binding) and `docs/plan/entity-first/e8-features.md`. For the shape of finished work look at `src/core/question`, `src/core/engine/question-tools`, `src/adapters/in/{http,cli,mcp}/question` and `src/main/question.module.ts`. The design is decided (ADR 0206): do not resize it. No behaviour change, no golden file touched, no casts, no `any`. **One commit per point, in this order**, each with its tests green; the runner stops a turn after 15 minutes, so commit early. If time runs short, stop at a committed point and list what is left. Tests use the real use case over small typed fakes that implement the port. If you find a real choice this text does not settle, ask one short question rather than guess.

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
4. **The entry points.** `src/main/workflow.module.ts` builds the queries once. The task, thread and message routes ask `annotateTasks` and `listThreadWorkflows` instead of a `reader()`. `src/features/workflows/adapters/in/{http,cli}` go to `src/adapters/in/{http,cli}/workflow/`, one file per route and command. `read_workflow` goes to `src/core/engine/workflow-tools/` in the shape of `question-tools`. `src/features/workflows/index.ts` stays as the entry in the feature list, as `src/features/questions/index.ts` does. The `workflows` field that holds the `WorkflowRepository` in `EntityDeps` stays for the plans feature; the new use cases get a field of their own beside it.

Another task changes `src/features/memory`. Leave `src/features/{memory,feedback,plugins,evals}` alone, except evals' import of `parseVerdict` and what the slot of point 2 needs in `src/features/plans`.

Tests to run: `test/core/workflow`, `test/workflow*.test.ts`, `test/verification-loop.test.ts`, `test/adaptive*.test.ts`, `test/plan*.test.ts`, `test/features/{workflows,plans,tasks}*.test.ts`, `test/tasks-route.test.ts`, `test/thread-summary.test.ts`, `test/server.test.ts`, `test/contract`, `test/features/registry.test.ts`.

## E8 slice 2: the memory feature

Check first that `src/features/memory/ports/out/topic.repository.ts` and `src/main/feature-list.ts` exist; if not, you are on a wrong base: stop and say so.

1. **Rules go to `src/features/memory/domain/model/`, pure.** `topic.ts` gets what `app/files.ts` has of notes (`noteText`, `addNote`, `matchingNotes`, `removeNote`, `legacyLines`), returning a new topic instead of changing one; `topic-name.ts` gets `LEGACY_TOPIC`, `checkTopic`, `sanitizeKey`, `memoryDir`; `memory-section.ts` the limits, guidance and rendering of `render.ts`, given topics already read; `agent-memory.ts` the view of `view.ts`; `note-view.ts` and `memory-import.ts` the types and pure parts of `notes.ts` and `import.ts`; `memory-overview.ts` the grouping of `overview.ts`. `noteId` needs the repository's `digest`: pass the function or the digest in.
   `scopeDir` and `projectKey` ask the disk, so `scopeDir(agentMemDir, repo, scope, create?)` becomes a method of `TopicRepository`.
2. **The adapters are classes.** `fs.ts` is `FsTopicRepository` in `fs-topic.repository.ts`; `claude-fs.ts` is `ClaudePersonalNotesReader` in `claude-personal-notes.reader.ts` (`projectsDir` read lazily from the environment, as now).
3. **Use cases**, each with its port, command or query and a unit test in `test/features/memory/`:
   - commands: `remember-note`, `forget-note`, `propose-note-change`, `confirm-note-change`, `reject-note-change`, `import-notes` (with a dry run that only plans);
   - queries: `recall-topic`, `recall-personal-note`, `list-notes`, `find-note`, `list-note-changes`, `get-memory-overview`, `get-agent-memory`, `get-memory-section`, `get-personal-notes`.
   A refusal is a `DomainError` whose message is today's text; the tool puts `error: ` in front where the text has it now. `ChangeConflictError` is kind `conflict`. `remember` and `forget` stay synchronous between read and write. The project of a turn comes from `FindThreadTaskPort` and the agent's workspace, as `projectOf` does.
   Confirm and reject use the `UnitOfWork`, not `store.transaction`; a stale change is stored as `stale` and then refused, as now: the refusal must not roll the mark back.
4. **No state set from outside.** `bindMemoryFiles`, `bindClaudeNotes` and `loadOverview` go. `src/features/memory/index.ts` exports `memoryFeature({ topics, personalNotes })`, which `src/main/feature-list.ts` calls with the two adapters (the `context` and `agentView` slots need nothing else), and `memoryModule(deps)`, which `featureUseCases` in `src/main/features.ts` calls by hand. `FeatureUseCases` gets `memory` by declaration merging. Tools read `ctx.features.memory`; routes, external tools and commands `deps.features.memory` or `ctx.features.memory`.
5. **Entry points.** `app/tools.ts` goes to `adapters/in/turn/memory.tools.ts` with its schemas, texts and order; the route, external tools and CLI are one file per operation under `adapters/in/{http,mcp,cli}`, with no `try`/`catch` and no repository. `app/` is empty and gone at the end.

`src/features/feedback` reads and writes notes through memory's old functions (`review-step.ts`, `curate.ts`). Its own migration is a later slice: here, give it only what replaces each call (the domain rules, and `TopicRepository` or the use cases from `ctx.features.memory`), and keep its behaviour exactly.

Another task changes `src/core/workflow`, `src/core/app`, the workflow entry points and the task, thread and message routes: leave those.

Tests to run: `test/memory*.test.ts`, `test/cli-memory*.test.ts`, `test/agent-route-memory.test.ts`, `test/features/memory*`, `test/features/feedback*.test.ts`, `test/feedback*.test.ts`, `test/plugin-server-paths.test.ts`, `test/agent-details.test.ts`, `test/contract`, `test/contract-golden.test.ts`, `test/features/registry.test.ts`.
