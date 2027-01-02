Check that the approved changes helped. Each proposal is a task of the lead that owns its target: its result arrives as a message when it ends. Until the changes have landed, end your turn without finishing this step, and do not poll.

For each target whose change landed, `run_eval` again on `regression` and on `holdout`, with at most {{trials}} trials and no `ref` (the change is in the checkout now), as the document `runs` says. Call `conclude_run` with `proposal_id` and `outcome`: `confirmed` only when the run beats the proposal's `before_run` by more than its interval, `refuted` when it does not. A run that did not finish is neither: report it. A change that did not land is not run: report it.

Return `report`: the report of the input, plus each proposal with its outcome and the runs that decided it.
