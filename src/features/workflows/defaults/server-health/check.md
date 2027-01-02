Check the running system. The symptom: {{symptom}}

The documents below are your checks. They have no order: pick those that fit the symptom. Every check is read-only, and this step changes nothing.

| Symptom | Checks |
| --- | --- |
| stuck, will not stop | `check-stuck-tasks`, `check-pending-human` |
| page down, restarted, slow | `check-server`, `check-restarts-and-rules` |
| denied, rules | `check-restarts-and-rules` |
| disk, clutter | `check-worktrees` |
| a health check, or no symptom | all of them, in this order: server, stuck tasks, pending human, worktrees, restarts and rules |

Write the report as the document `report` says.

Take exactly one outcome, the first that fits:

- `act`: you propose an action of your own, whatever is left for others.
- `hand_off`: you have none of your own, and something goes to another agent, as the document `hand-off` says.
- `reported`: only the human has something to do. Nothing is asked and nothing is confirmed: the report, with the exact commands, is the end.
- `healthy`: there is nothing to do.

Give `report`, `actions` (each proposed action with who does it; empty when none) and `autonomous` (true only when the request gave you autonomy for these actions, as the document `confirm-before-acting` says).
