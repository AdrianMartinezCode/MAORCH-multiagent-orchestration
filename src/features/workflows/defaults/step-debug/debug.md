Find the root cause of this bug and fix it:

{{symptom}}

Earlier results you need: {{earlier}}

Write a test that reproduces it first, then fix it on your own branch and commit there. Run the repo's check commands. Do not merge or push.

Take `fixed` when a test reproduced the bug, the fix is committed, that test passes and the checks fail nowhere they passed before. Take `not_fixed` in every other case: you could not reproduce it, did not find the cause, or have no fix that holds. Never fix by guessing.

Give `cause` (the root cause), `branch` (the branch with the fix), `test` (the test that reproduces it) and `tried` (what you tried and what came of it). With `not_fixed`, write `unknown` or `none` for what you do not have.
