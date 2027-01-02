# File map

Where today's files go. It fixes the owner of each file; the epic's tasks decide how a file splits inside its entity. Paths on the left are under `src/`.

## Entities

Beyond the six the standards name, the code has these: `turn`, `model`, `schedule`, `subscription`, `plugin`, `worktree`, `metrics`.

| Entity | From `core/domain` | From `ports` | From `core/app` | From `features` |
| --- | --- | --- | --- | --- |
| `task` | `task`, `task-limits` | `store/task` | `task-service`, `task-guards`, `task-workspace`, `task-feed`, `queries/task-views`; from `tasks`: ownership, relation and state rules | `tasks/*` |
| `approval` | `approval` | `store/approval` | `approvals` | `approvals/*` |
| `question` | `question` | `store/question` | | `questions/*` |
| `message` | `message`, `address` (resolving a target goes to `agent`) | `store/queue`, `store/thread` | `post`, `queries/graph` | |
| `agent` | `agent`, `agent-code`, `agent-spec`, `agent-config/*`, `team`, `skills`, `prompt-files` | `definitions`, `capabilities` | `agent-config`, `queries/team-list` | |
| `plugin` | `plugin-*` | | | |
| `gate` | `gate`, `gate-traces`, `action`, `rule-assignments` | `gate`, `store/gate`, `store/audit`, `store/settings` | | |
| `turn` | `turn`, `steps`, `tool`, `metrics`, `events` | `runner`, `store/agent-activity`, `store/turn`, `store/step`, `store/session` | `queries/subagents`, `queries/instance-metrics` | |
| `model` | `models/*` | `model`, `models` | `models/*` | |
| `schedule` | `sources` | `store/schedule` | `schedules` | |
| `subscription` | | `store/subscription` | `notices` | |
| `external-caller` | | `store/external` | | |
| `metrics` | | `store/metrics`, `store/metrics-facts`, `store/browse`, `store/log` | `queries/metrics-series` | |
| `worktree` | `worktree-sweep` | `workspace` | | |

## Shared

`caller`, `all-of`; `ports/clock`, `ports/ids`, `ports/events`; `Transactional` from `ports/store/store`. `core/domain/types.ts` (a barrel) is deleted when its last importer moves.

## Engine

`dispatcher`, `loop`, `runners/*`, `turns`, `commit`, `watchdog`, `task-timeout`, `cancel`, `when-free`, `act`, `tools`, `code-tool`, `capability-tool`, `context`, `team-context`, `thread-context`, `chain/*`, and what is left of `tasks` (applying task changes inside a turn's commit, settling tasks after a run).

`dismiss` goes to `core/message` (E3): entities need it, and they may not import the engine.

## Workflows

`core/domain/workflows/*`, `core/app/workflows/*`, `queries/workflow-runs` and `queries/verification-loop-runs` go to `core/workflow`: the engine and the page need them without the feature. The `workflows` feature keeps its tool, route and CLI.

## Adapters

| Folder | Goes to |
| --- | --- |
| `http`, `mcp`, `cli` | `adapters/in/` |
| `sqlite`, `swipl`, `claude`, `antigravity`, `openai`, `fake`, `definitions`, `git`, `headless`, `capabilities`, `system`, `memory` | `adapters/out/` |

A feature's own adapters stay in the feature, split the same way: `features/<id>/adapters/{in,out}/<tech>/`.
