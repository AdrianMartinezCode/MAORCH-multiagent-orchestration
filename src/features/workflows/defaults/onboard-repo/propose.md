Write the proposal the human will approve. Create no task and write no file.

**Apply the advocate's verdicts once**: drop what it drops, and do not have the dropped items researched again. Add an agent for a gap you accept. For every agent you keep next to a core twin, write the domain reason; if you cannot give one, drop the agent. Do not ask the advocate a second time.

Load `proposal` and write the proposal in the shape it gives, so that each item can be approved, modified or denied on its own:

1. the detected recurring tasks, with evidence;
2. the proposed plugin agents, each with the tasks it takes;
3. the teams;
4. the workflows;
5. the core agents reused, and for which tasks;
6. what the advocate dropped, and every `overlaps_core` warning as a plain per-agent sentence ("agent x could maybe do the same work as default agent y"), each with the advocate's reason for keeping the agent or the decision to drop or reuse;
7. evaluate now or later, and the cost estimate. You may recommend either, leaning on the profile (for example a small repo with a declared test command), but the human's answer decides. "Now" covers the whole evaluation set, at most 5 tasks, with no further approvals. Give the estimate for the rest of the work by tier (T0 $4, T1 $7, T2 $11, T3 $16), and say that it is advisory and that only the $25 ceiling is enforced. Say that approving the land later also registers the plugin.

When a plugin agent needs the product's tools, item 2 says how it gets each one, and the proposal states the four limits of the document `tool-access`, before the human reviews any file.

When your inputs hold an earlier proposal and the human's note on it, change that proposal as the note says and write it whole again.

The human's changes come back to you at most 3 times. After that the run holds the step `approval` for you, and you decide: `again` asks the human the same proposal once more, `end` stops the run. You cannot approve in the human's place.

Return `proposal`, whole: it is all the human sees. It must stay under 16 KB.
