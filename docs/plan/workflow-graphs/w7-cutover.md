# W7: cutover

After W5 both systems stand side by side, and the new one is offered to nobody. This epic moves every user of the old one over, and then removes it. It is based on a map of the code made on 2027-01-02, at `cc2e737f`.

## Rules

1. Every slice leaves the branch working, but the epic reaches `main` as one pull request or in an order where no agent's text names a tool it lacks.
2. The switch (7e) is the only slice that changes what agents do. Everything before it can be undone by not switching.
3. Old tasks keep their labels, titles and steps on the page. Nothing in the database is rewritten or deleted.
4. The removal (7f) comes after a run in a sandbox with real models has worked.

## What is decided

| # | Question | Decision |
|---|---|---|
| 1 | The engine writes `Workflow: <name>` as the first line of each node's task, as the old lead did | It stays: titles and the push scan need it. Who reads a run asks the run tables first; the text is used only for a task that belongs to no run |
| 2 | How a run is told from an old one | By the task's place in the run tables (owner, or the task of an attempt), never by its text. So a node's task is never listed as an old run of its own |
| 3 | 26 stored plans | They stay in their tables, with a read-only view in the CLI and in the task's route. Copying them into runs would invent graphs and attempts that never existed. This replaces row 27 of the design |
| 4 | `workflows:` in agents, teams and plugins | Stays, and means the shapes recommended to that agent or team. A name that no shape has is a warning in the listing, never an error that stops the agent |
| 5 | A plugin's `workflows/` folder | The loader reads two forms: `<name>.json`, which is a shape as `define` takes it, and today's markdown folder. A folder becomes one `owner` step for each file in its order, with the text as its instructions, and a loop kind becomes a loop between its maker and its verifier. A folder that cannot be turned into a shape is listed as such, and the rest of the plugin loads |
| 6 | Shapes of a plugin in the store | Scope `plugin:<id>`, written when the plugin is loaded, a new version when the content changes, archived when the plugin is removed. They are the plugin's texts, so they pass the same checks as an agent's shape, and never replace a default |
| 7 | How the server starts a run | `StartRunCommand` with the server as the one who starts, only for shapes marked `system`. It is used for `eval-investigate`. The weekly `eval-review` stays a message of `eval-lead`'s schedule, which starts the shape itself (decision 12) |
| 8 | The planner | It draws a graph instead of filling a step library: it reads the recommended shapes and the `step-…` presets, and answers with a shape, checked and stored as ephemeral, for the lead to start. It never starts it. The sizes and limits of `plan-sizing` stay as its advice |
| 9 | A verdict in `scorecard-week` | Taken from the outcome of the step when the task belongs to a run (`findings` is a fail), from the `Verdict:` line otherwise |
| 10 | A conversation or an old run that is open at the switch | The old tools are not offered any more, and a call to one answers which new tool to use and that its old plan can be read. The update of the server waits until no old run is open; the release steps say how to see that |
| 11 | The page | Not redesigned. The same routes and response shapes, filled from shapes and runs: name and step on rows, a list of shapes, the runs of a shape and their steps in the order they ran. The two special panels for plans and loops get no data for new runs, and go with the redesign of the page |
| 12 | An agent that is not in a task: a schedule's message (the weekly `eval-review`), a person who writes to `lead` or `ops` in a plain conversation | `start` opens a task of that same agent for the run and says so: asked for by the human, with its thread's taint, project and workspace, and its result told in the conversation it came from. Only when the turn answers a schedule or a person in this server's own page or CLI; on a message of another agent or an outside caller it is refused as before, because they have `create_task`. Today these agents follow a folder there too, and nothing may get lost |

## Slices

| | What | After |
|---|---|---|
| 7a | `workflow-title` and the verdict reader move to where the new code and the evals can use them. No change in behaviour | W4, W5 |
| 7b | Views from run data: labels, the two page routes, the sweep and the scorecard (decisions 1, 2, 9), with the text as the fallback | 7a |
| 7c | A plugin's shapes: loader, both forms, listing, `plugin_format`, `scaffold_plugin`, `validate_plugin` (5, 6) | W5 |
| 7d | The server starts `eval-investigate` as a run (7), behind the option of W5 | 7a |
| 7e | The switch: the tools offered to all, the new prompt block in place of the old one, and the texts of `lead`, `planner`, `eval-lead`, `bughunt-lead`, `onboarding-lead`, `ops`, `verifier` and of four teams (4, 8, 10) | 7b–7d |
| | A run in a sandbox with real models: `quick-change`, a graph that an agent drew, and `dev-change` with a person's answer | 7e |
| 7f | The removal: `read_workflow`, `get_plan`, `set_plan`, `update_plan`, their rules and facts, `src/core/workflow/`, the writing side of `src/features/plans/`, the eight folders, seeds and goldens of these. Each removed test names what replaces it | the sandbox run |
| 7g | Guides, `CLAUDE.md`, README; ADR 0108, 0110, 0119 and 0120 marked superseded | with 7f |

## Where it can go wrong

- **Text recognisers fail without an error.** Each of the seven gets a test with an old task, a node's task and an owner's task before it changes.
- **Plugins.** The registered ones must load the same before and after. None has a workflow folder today, so a fixture stands in for one.
- **Texts.** A test reads everything agents are given (prompts, skills, teams, default shapes, the plugin template) and fails on an old tool, a folder or a file of one.
