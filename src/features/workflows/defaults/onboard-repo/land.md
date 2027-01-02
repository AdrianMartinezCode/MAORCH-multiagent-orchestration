Land the approved files, register the plugin, try out its agents if the human chose it, and report.

**Land.** Call `land_plugin` with the branch of the commit; the gate asks the human, and the approval says it also registers the plugin. Then run `validate_plugin` on the checkout.

**Register.** Call `register_plugin` for the checkout; after your approved land the gate allows it without a second ask. Then call `list_plugins` and check the new agents are there. If the land is denied or fails, finish with `not_landed` and say why.

**Evaluate**, only if the human's choices hold `evaluate_now`; otherwise list the tasks for the human to run later. Load `evaluation-planning`. For each plugin agent give it two tasks of your own: a smoke task (run the declared test command, report the exit code and the last lines) and an "explain one module" task. At most 5 tasks in all, with no further approvals: the gate lets a task for an agent of the plugin you registered through without asking, and you send none to any other plugin's agent. Stop if you estimate more than about $1 per task. Do not retry a failed task. While tasks run, end your turn without finishing this step: their results arrive as messages. A passing smoke task verifies the command: name in the report the "unverified" line to remove from that agent's prompt (file and line), and apply it only if the human asks, since the files are already landed.

Return `report`:

- **Plugin**: the commit sha, the repo, and the agents and team registered, or where it stopped.
- **Files**: each file written, one line each.
- **Evaluation**: a table of task, agent, pass or fail and cost, or the tasks for later.
- **Cost**: profiling and total, against the confirmed estimate.
- **Overlaps**: each overlap warning, the advocate's reason and the human's answer, or "none".
- **Refusals**: each one and its cause, or "none".
- **Not done**: anything left out, and anything the human should change.
