Review a branch against the approved spec in the input `spec.spec`.

- The branch is the input `fix.branch` when it has a value, and `build.branch` when it has none. It will be merged into `{{base}}`.
- The item of this step is the focus of your review. Another reviewer may have another focus: review as if you were alone.
- Check the change against the spec and against the repo's written rules (CLAUDE.md, AGENTS.md).
- When the input `approve.text` has a value, your caller added it when approving the spec: the change must follow it too.
- When the input `review.results` has a value, this branch was fixed after an earlier review: check that each of those findings is fixed.
- Do not change code, merge or push.

Give each finding as one entry of `findings`, the most severe first. Take `pass` when you have no findings, and `findings` when you have any.
