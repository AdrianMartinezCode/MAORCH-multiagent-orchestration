A review found problems in a change. This is the one fix round.

Continue the branch of the input `build.branch`. The approved spec is the input `spec.spec`. When the input `approve.text` has a value, your caller added it when approving the spec: follow it too. Fix only the findings in the input `review.results`; a finding that two reviews report counts once. Do not weaken, skip or delete a test to make it pass. Run the repo's check commands and commit. Do not merge or push.

Give `branch` (the branch you committed on), `done` (what you fixed, and any finding you did not fix with the reason) and `evidence` (the check commands you ran and what they printed).
