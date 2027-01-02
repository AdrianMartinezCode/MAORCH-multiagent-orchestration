---
name: propose
description: The one question; the human decides every proposal and case change in one approval, and case changes alone need none and land by themselves (except in a tainted thread, which asks)
agent: eval-lead
gate: human
next: [confirm]
order: 8
---
Load `proposal-writing`. Call `propose_change` once, with every proposal (`target`, `change`, `findings`, `evidence_runs`) and the designer's `case_changes` (branch and files). With a proposal in it, the gate asks the human once for the whole batch: this is the review's only question. Until the grant comes, create no task and write no file.

**Case-only batch.** A batch may hold only `case_changes` (the designer's branch and files), with no `proposals`: new cases need no evidence run, so make that call when the findings call for cases and no change to an agent. By the human's standing decision of 2026-12-27 it is allowed at once, asks the human nothing and still lands on `main` by itself; name the branch and the landing task in your report. The one exception is a tainted thread (one holding an outside event): there the call asks, so end your turn and call it again unchanged once approved. A proposal that changes an agent or a team needs `findings` and `evidence_runs` as before. Case files under a held-out folder are refused.

List every changed file of the branch exactly, follow the naming rules in `proposal-writing`, and do not commit to the branch after proposing.

On the grant each proposal becomes a task for the lead that owns its target, and a row recorded as approved. `case_changes`, once the call is allowed (at once when alone), become one task for `ops` that lands the branch's commit on `main`. A commit gets one such task, ever: a repeat only names it and its state, and after a failed or canceled one the cases need a new commit. You hand nothing on yourself, and you get no message about that landing. If the human rejects the batch or the call is denied, nothing was written. A rejection is final: do not retry it, and never send its case changes again alone, as the call refuses a commit the human rejected. With no proposal worth making, stop and report that.
