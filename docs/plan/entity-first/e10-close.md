# E10: close

The last epic. What no entity owned yet gets its place, the old folders go, and the docs say what is true. No behaviour change.

## What moves

| Now | New |
| --- | --- |
| `src/ports/store/metrics.ts`, `metrics-facts.ts`, `src/core/app/queries/metrics-series.ts` | `core/metrics/`: the series arithmetic and the types in `domain/model/`, `MetricsReader` in `ports/out/`, queries `get-metrics-series` and `list-metrics-turns`. A turn's own metrics stay in `core/turn` |
| `src/ports/store/log.ts` | `AuditLogReader` in `core/gate/ports/out/`, with a query `list-log` beside the gate's other queries |
| `src/ports/store/browse.ts` and the database tab | no rule and no entity: it shows raw tables. Its port `DbTableReader` goes to `core/shared/` and the route reads it directly: a written exception in [patterns.md](../../standards/patterns.md), for this tab alone |
| `src/ports/store/store.ts` | gone. `main` passes each repository; the SQLite class that opens the database gives them by field, as it does now |
| `src/core/domain/worktree-sweep.ts` and `adapters/out/git/{sweep-plan,sweep-apply}.ts`, `listInstances` in `adapters/out/claude/instances.ts` | `core/worktree/`: what may be swept and why not in `domain/model/`, the git steps behind `WorktreeGateway`, queries `list-worktrees` and `plan-worktree-sweep`, command `sweep-worktrees` |
| `src/ports/workspace.ts` | `core/worktree/ports/out/workspace.gateway.ts` |
| `src/main/{stack,cli-main}.ts` | one file per thing they start, each under 300 lines; `stack.ts` and `cli-main.ts` only join them. The reads that several modules build for themselves (`ListPendingApprovals`, `ListPendingQuestions`, `FindTaskChain`, `GetTask`, `ExplainAction`) are built once and passed |

## Slices

| # | Slice |
| --- | --- |
| 1 | `core/metrics`, the log and the database tab |
| 2 | `core/worktree` |
| 3 | `main` and the store |
| 4 | The lists `test/layers-legacy.json` and `test/layers-old-names.json` are empty and go, with `LEGACY_ROOTS`, `LEGACY_APP_IMPORTS` and the rules of the old folders. The layer test checks only the new layout |
| 5 | Docs: [architecture.md](../../architecture.md) (layers, the chain's order and paths, one file table per entity), `CLAUDE.md`, the guides, the `add-agent` skill; the diagrams page is redrawn from the code or removed |

1 and 2 run side by side, 3 after both, 4 after 3, 5 beside 4.

Seven audits then read all of `src/` against the standards, and a behaviour review the whole change. What they found was fixed in slices 5 to 11; the changes of behaviour are in [differences.md](differences.md#e10-metrics-worktrees-main). The briefs the builders worked from are in the history of this folder.

## The last check

- An audit of the whole tree against every rule of the standards, split by folder, none of it by the builder who wrote it.
- The full check, the browser tests, and a server on a copy of the live database beside the live one: same answers on every read route, the page looked at in a browser.
- The list of differences accepted on the way, epic by epic, in the plan's README.
