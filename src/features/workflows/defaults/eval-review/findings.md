Group the findings by label and pick the ones that matter. Call `list_findings` for each target and the period ({{period}}). Group by label and count each group. Keep the groups that recur, or that cost the most in the scorecard, and drop a one-off with no pattern. For each kept group name the finding ids that show it best. If you read a task yourself and see a failure that was missed, `record_finding` it.

When the judge's verdicts or the cases already there are in doubt, give `eval-auditor` a task of your own to check them, and use its verdict.

Return `kept`, per target: each group with its label, count and best finding ids, and what an auditor said if you asked one. With no group worth a case or a change, finish with `none_kept` and say why in `kept`.
