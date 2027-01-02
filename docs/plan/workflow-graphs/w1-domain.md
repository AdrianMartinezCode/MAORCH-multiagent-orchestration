# W1: the domain of workflow graphs

Pure code in `src/features/workflows/domain/`, with no port, adapter, clock, id or wiring. Nothing else uses it yet, so behaviour does not change. Read [semantics.md](semantics.md) first: it is the specification, and this file only says where things go.

The folder `src/features/workflows/` already has an `index.ts` for the old feature. Leave it as it is.

## Files

| File in `domain/model/` | Holds |
|---|---|
| `graph.ts` | `Graph`, `GraphNode` (a union by `kind`: `agent`, `human`, `workflow`, `end`), `GraphEdge`, `GraphLimits`, `GraphParameter`, and the caps |
| `graph-paths.ts` | Forward edges, loop edges, what a node can reach by forward edges, which nodes always ran before another |
| `graph-returns.ts` | Which nodes have always returned before another |
| `graph-check.ts` | `checkGraph(graph, known)`: every problem at once, each with the node or edge it is about. `known` is plain data: the agents that exist and the shapes a graph may nest |
| `condition.ts` | `when`: a closed set of comparisons as data, and its evaluation |
| `template.ts` | `{{parameter}}` in instructions; anything else in braces is a problem |
| `run.ts` | `WorkflowRun`: graph, parameters, revision, arrivals, turned-away marks, executions, edge counts, ends reached. Functions: `start`, `due`, `begin`, `finish`, `fail`, `hold`, `decide`, `result` |
| `run-items.ts` | `for_each`: items, how many at once, the worst outcome, `left_out`, failed items |
| `run-inputs.ts` | The inputs of a node from earlier outputs, last round or all rounds |
| `run-revision.ts` | Whether a new graph may replace the one of a run, and the run with it |
| `shape.ts` | `Shape`: identity, scope, origin, lifetime, status, version; its versions, copies and expiry |
| `shape-access.ts` | Who may see a shape, start it, change it and make it persistent |
| `shape-name.ts` | Which shape a name means |

Errors in `domain/errors/`, one per file. Split a file that passes about 250 lines.

## Rules that are easy to get wrong

- A node starts only when nothing that moves can reach it by forward edges. `held` executions (waiting for the owner, an answer or an approval) move.
- After a loop edge, also nothing may run at a node that the target reaches by forward edges.
- When a node reached by a loop edge starts, forward arrivals and marks that came from nodes it reaches are removed. Loop arrivals stay.
- A node that ends marks every node it could reach by forward edges and no longer can. `join: all` drops its arrivals if it has a mark; `join: some` and `end` ignore marks.
- An edge due beyond its limit becomes the node's `exhausted` edge. That edge is a forward edge and counts in every rule above.
- Counts are by `from`, `to` and `on`.

## Tests

- `test/features/workflows/domain/`, or where the structure tests want them. One file per model file.
- The two graphs from the review, by name: a join whose branch was rejected, and a round whose old results must not leak.
- **A property test** over generated graphs that pass `checkGraph`: no run hangs, every run ends, no node runs twice at once, no `join: all` starts after a branch turned away, and no arrival of an earlier round survives. It covers forks, crossing loops, both joins, errors, held nodes, `for_each` and revisions. Seeded, at most 5 seconds, and it prints the seed when it fails.
- Each check of `checkGraph` has a graph that breaks only that check.
- `dev-change` and `verify-change` drawn as graphs pass the check and run to each of their ends.
