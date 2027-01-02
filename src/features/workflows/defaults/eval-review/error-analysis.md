Your item names one target, its weakest dimensions and the ids of the tasks sampled from it. Read those tasks and label each failure.

Read each task with `get_task_trace` (its input, result and steps, whoever created it), write in your own words what went wrong, then label it from the failure taxonomy (seeded from MAST) with `record_finding`: one finding per failure, labelled by its first wrong step. A long trace comes back with its first steps, its last ones and every denied step; a `[cut]` step marks each gap and names the offset, so read a gap with `get_task_trace` and `offset` before you label a failure that may be inside it. A task that went right gets no finding.

If the sample's signals are mostly timeouts, say so in your notes: they dominate some agents' signals and may hide other failures.

Return `findings`, the finding ids with their labels (ids, not a summary of the tasks), and `notes`.
