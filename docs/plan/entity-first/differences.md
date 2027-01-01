# What behaves differently after the migration

The migration moves code; it does not change what the system does. These are the small differences found and accepted on the way, by epic. Everything else is meant to be as before.

## E5: messages, schedules, subscriptions

- `POST /api/messages` answers 500, not 400, when it fails for an unexpected reason.
- `subscribe` refuses `level: null`.
- A schedule's warning is written after its clock is stored.
- A stored `task:` thread with no id is ignored.

## E6: gate

- `PUT /api/settings/gate-traces` answers 500, not 400, when it fails for an unexpected reason.
- `gate trace <id>` of a decision without a trace also reads the trace settings.

## E7: turns and engine

- The error text differs when the decision of a tool use is missing.
- Releasing a turn always has a transaction of its own; cancelling a thread is one transaction.
- `get_task` inside a turn reads the whole chain of parents.

## E8: memory, feedback, plans, workflows, plugins

- A plan and its event are stored in one transaction.
- A bug or a file error inside a plan or workflow tool is reported as a failure, not shown to the agent as `error: ...`.
- Any refusal of the domain inside a feedback tool is shown as `error: ...`.
- `feedback reactions cap|model` exits 1, not 2, when saving fails for another reason than a wrong value.
- "The daily cap is reached" is remembered per instance of the server.
- The sandbox scripts have no reaction reader and no note reviewer, so they do not call `claude` for these.
- `CLAUDE_CONFIG_DIR` is read at each use; `pnpm cli workflows` also reads tasks; `GET /api/agents` reads each attached workflow folder once per request.

## E9: evals

- Cancelling a run that has ended is refused; before, it was ignored.
- `list_label_queue`, `get_calibration` and `list_reports` ignore arguments they do not declare, and do not write them to the audit.
- `evals scorecard` checks `--since` before it loads the agents.
- The scorecard tools show any refusal of the domain as `error: ...`.
- Reports of the daily signal check are timed by the server's clock.
- Refusals that the real server could never give are gone: "no judge configured", "a run cannot take a ref here", "runs cannot be started from here", "labels cannot be recorded from here".

## E10: metrics, worktrees, main

- The times of `GET /api/metrics`, the sweep and its report come from the server's clock object, as everywhere else.
- A call to `/mcp` reads the thread's context before the thread's task.
- The labelling reads change only in how often they read: the step counts of every named task are read before the first answer is checked; an agent, a rubric or a held-out check is read once per list; the trace of a task and a label item read the chain twice.
- `pnpm layers:prune` is gone, with the lists it kept.
- A reply to a task, or a cancel, is refused when the task ended while the gate decided; before, it was dropped and answered as if it had landed.
- Opening or closing an eval report, concluding a run and recording a batch of proposals are one transaction each; a crash between the writes no longer leaves half of them.
- An eval run's cancel that fails for another reason than a refusal is logged.
- A workflow file that cannot be read is that workflow's error, as a broken one is; any other failure while its steps are read is no longer hidden.
- What cannot be read is never taken as missing ([ADR 0220](../../decisions/0220-unreadable-definitions-hold-their-agents.md)): an unreadable teams, rules or agent file denies its agents. Before, they acted without those rules.
- A missing or broken `config/models.json` is reported with its path; an unreadable skill or subagent file gives the real reason instead of "no file".
- Two submissions of the same feedback at once leave one triage task: the one that comes second stops its own and says so. Before, both ran.
- Reading the tasks of a reaction, and the plan of a task, no longer hides an error that is ours; only a task that cannot be read, or a workflow that does not load, is left out.
- An agent folder with an unreadable file is treated as one with a broken `agent.md`: listed with its reason, left out of the specs. A bug of ours in that reading is no longer taken for a broken agent. An `afterTurn` hook that cannot load prints why.
- A turn of the SDK runner that is stopped while it wraps up a spent budget ends as what stopped it: cancelled by the human it stays cancelled; timed out, stalled or without the agentbus server it is released. Before, all four failed the message for good.
- In both Claude runners, a cancel that lands between the end of a refused run and its write stays a cancel.
- An outside session reads the text of a refusal only. Any other error is logged by the server and answered with `error: internal error`; before, it could show paths of ours.
- `GET /api/plugins`: an error that is ours answers the default `Internal Server Error`; a broken registry file still answers with its message.
- The server's lock: one that cannot be read, or a new one that names no pid, stops the start with its reason; before, it was taken over. One left without a pid, as a power cut leaves it, is still taken over after 10 seconds.
- `pnpm cli external` with a missing name or an unknown action exits 2 with the usage. The advice for a refused token names `--save`.
- The waiter's log names the error's code where it said nothing or `retry error`. `external remove` deletes the token file after the caller is removed.
- The model that reads a reaction sees `...` after a request or result that was cut.
- Evals: a `since` too far back for a date is refused (400) instead of a server error. A case of a running or interrupted run with fewer results than planned has no pass rate yet; before, it was worked out from the trials that had run.
- An agent's name is valid everywhere its folder loads: a workflow file may name `data_gen`. `rules:` keeps refusing a capital or a leading `-`.
- A completed verification loop that was never checked shows as accepted, not passed. In a decision's trace, two clauses of one name show the one that decided. A plugin agent with two refused keys may be told about the other one first.
- Plugins: `plugin_format` names every key a plugin agent may not set (three evals ones were missing). `scaffold_plugin` accepts every agent name that loads, such as `data_gen`, of any length. A workspace inside the repo whose name starts with two dots, such as `..data`, is accepted.
