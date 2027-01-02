Investigate the behaviour report `{{report}}` about `{{target}}`, which names these tasks: {{tasks}}. Do it yourself. The whole investigation has a budget of about $3, shared with every run it starts: read first, measure with the fewest trials that settle it, and stop early when the reading already does.

**Read.** Call `list_reports` (status `investigating`, and the target) and find the report: its kind, its reporter, what happened and what was expected. Other reports on the same investigation are listed too, and one verdict closes them all. Call `get_task_trace` for each cited task, newest step first or from `offset` 0, as far as you need to see what happened: its input, its steps and its result. If the report names no task, call `sample_tasks` for the target (last 10) and read the ones that look like it. A cited task that does not exist, or that is an eval trial, is a reason to say so in your summary, not to guess. Write down, in your own words, what the reporter claims, what the trace shows and whether the two agree. Do not decide yet.

**Classify.** Pick what fits. It is a lean, not a verdict:

- **The agent did something its definition or skills should have prevented**: a failure label, a missing or ignored rule, a wrong decision. Name the label from the taxonomy (`list_findings` shows those in use) and, when it is worth keeping, have `eval-designer` record it with `record_finding`: a task of your own to it with the task id, target, label and a note.
- **The trace shows nothing wrong, or the reporter misread it**: `not_reproduced` in mind.
- **The failure came from outside the agent** (the server, a tool, the environment, a broken repo or a missing credential): `not_an_agent_problem` in mind.
- **Something went wrong once, and nothing links it to the agent's habits**: `one_off` in mind.

**Measure.** Test the lean with the cheapest evidence that can change it:

1. `get_scorecard` for the target: is the dimension the report touches weak, and is `n` large enough to say so?
2. `sample_tasks` for the target with `n` 10; read the traces of those that match the report. Count how many show it out of how many you read.
3. The judge sample (`judge_sample`) cannot take task ids, so do not ask for a fresh judging of the cited tasks. Use the verdicts already recorded beside the labels, which `sample_tasks` and `get_task_trace` show, together with the trace, and say that you did so.
4. One run, only when it can decide: the report is a regression, or you lean to `confirmed` and the cases that already exist would catch it. Call `run_eval` for the target on `regression` with `trials` 3, and with `ref` set to the designer's branch when the cases are not merged. Then end your turn without finishing this step, and do not poll: the run's end arrives as a message, and you read it with `get_eval_run`. Do not start a run when the trace already settles the verdict, and never start a second one.

**Verdict.** Pick one, as your outcome:

- `confirmed`: the behaviour is real and repeats, or one trace shows a rule broken with no doubt. Give a severity: `high` when it can lose work, spend money or touch what it should not; `medium` when it makes the result wrong but is caught later; `low` for a lapse with little cost.
- `not_reproduced`: you read the cited tasks and recent ones, and the run if you made one, and it does not show. Say what you read.
- `one_off`: it happened in the cited task and nothing else shows it.
- `not_an_agent_problem`: the cause is outside the agent (server, tool, environment, data). Say what you think it is and who should look: `debugger` for a code defect, `ops` for the server or environment.

A report that is only a doubt (`suspicious`, `other`) may well end as `one_off` or `not_reproduced`; do not confirm to be polite.

Return `verdict` (the outcome you picked), `severity` (`low`, `medium`, `high`, or `none` when not confirmed), `summary` (two or three sentences a reporter can act on: what you found, from which tasks, and what happens next) and `evidence` (the tasks read, the repeats out of them, the dimension numbers, the finding ids, the run id with its pass@1 and the designer's branch and files if any, and what each does not show).

With `not_reproduced`, `one_off` or `not_an_agent_problem`, close the report now as the document `closing` says, before you finish; with `not_an_agent_problem` the `summary` says who should look and at what. With `confirmed`, leave it open.
