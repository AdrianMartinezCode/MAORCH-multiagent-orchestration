Measure what the findings cost, write what the runs show, and bring the human one batch.

**Run.** Call `run_eval` for each target on the suites the findings call for (`regression` by default), with at most {{trials}} trials, as the document `runs` says. The new cases are on the branch of the input, not in the server's checkout: pass that branch as `ref` (`run_eval(target, suite, trials, ref)`) so the run reads the target's cases from there; the run records the ref and the commit its cases came from, so the grid says which version ran. Do not ask a session to update the checkout.

**Conclude.** Call `conclude_run` once per run, with what it shows: the pass@1 and interval, the cases that failed and the finding each answers. Say what the run does not show. Do not use a run's conclusion as evidence for a change when its judge is not calibrated.

**Propose.** Load `proposal-writing`. Call `propose_change` once, with every proposal (`target`, `change`, `findings`, `evidence_runs`) and the `case_changes` (the branch and files of the input). With a proposal in it, the gate asks the human once for the whole batch: this is the review's only question. Until the grant comes, create no task and write no file: end your turn, and make the same call again once it is granted.

A batch may hold only `case_changes`, with no `proposals`: new cases need no evidence run, so make that call when the findings call for cases and no change to an agent. By the human's standing decision of 2026-12-27 it is allowed at once, asks the human nothing and still lands on `main` by itself. The one exception is a tainted thread (one holding an outside event): there the call asks, so end your turn and call it again unchanged once approved. A proposal that changes an agent or a team needs `findings` and `evidence_runs`. Case files under a held-out folder are refused. List every changed file of the branch exactly, follow the naming rules in `proposal-writing`, and do not commit to the branch after proposing.

On the grant each proposal becomes a task for the lead that owns its target, and a row recorded as approved. `case_changes`, once the call is allowed, become one task for `ops` that lands the branch's commit on `main`. A commit gets one such task, ever: a repeat only names it and its state, and after a failed or canceled one the cases need a new commit. You hand nothing on yourself, and you get no message about that landing. If the human rejects the batch or the call is denied, nothing was written. A rejection is final: do not retry it, and never send its case changes again alone, as the call refuses a commit the human rejected.

Outcomes: `proposed` (the batch holds proposals), `cases_only` (only cases: name the branch and the landing task), `nothing` (no proposal worth making and no case), `rejected`. Return `proposals`, each with its id, target, owning lead, task, `before_run` and approval state, or "none", and `report`, under 25 lines:

- **Target**: what you reviewed and why it was the weakest.
- **Findings**: counts by label, with the ids that matter.
- **Runs**: run ids with pass@1 and the interval, and what each shows.
- **Proposals**: each with its owning lead and its approval state, or "none".
- **Not done**: anything left out, and what the human should look at, with what waits for a label.
