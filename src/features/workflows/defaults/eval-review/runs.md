`run_eval` answers with a run id at once, and the run goes on in the background. **Do not poll.** Start the runs that do not depend on each other together, then end your turn without finishing this step. When a run ends, a message with its totals (pass@1, pass^k, skipped, cost) arrives, and you read the grid with `get_eval_run`. Finish this step only when every run you need has ended.

A run that is not worth finishing (a wrong `ref`, a suite you did not mean) is stopped with `cancel_eval_run`; you may cancel only a run you started. A canceled run keeps the trials already graded and ends as `canceled`; it is no evidence for a claim about the whole suite.

A run spends money: run what the findings call for, not more. Run the holdout suite only as a whole, and never with a `ref`. Keep each run id with its pass@1 and interval.
