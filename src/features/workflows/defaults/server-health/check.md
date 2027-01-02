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

Take `healthy` when there is nothing to do. Take `act` when you propose an action of your own. Take `hand_off` when all that is left is for someone else to fix, as the document `hand-off` says.

Give `report`, `actions` (each proposed action with who does it; empty when none) and `autonomous` (true only when the request gave you autonomy for these actions, as the document `confirm-before-acting` says).
