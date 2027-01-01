# How a workflow graph is checked and run

The exact rules behind the [design](design.md). They belong to the domain and depend on no database, model or agent. Where this file is more precise than the design, this file wins.

## Edges

An edge has `from`, `to` and what takes it:

| `on` | Taken when |
|---|---|
| an outcome of the node | the node ended with it |
| `error` | the node failed after its retries |
| `exhausted` | a loop edge of this node was due and has been taken `max_times` already, or its target has reached `max_runs` |
| `unchanged` | a loop edge was due, and the output it names (`unchanged_output`) equals the one of this node's previous execution |

- A **loop edge** is an edge with `max_times` (1 to 10). Every other edge is a **forward edge**.
- `to` may be `$owner`: the run stops there and wakes the owner to decide.
- An `error` without an edge goes to `$owner`. `exhausted` needs an edge wherever a loop edge leaves.
- Several edges on one outcome are all taken: that is how branches start.
- `when` narrows an edge. If every edge of an outcome has a `when`, one more edge with `else: true` is required, and it is taken when none of the others is.

## Checks before a graph is stored or started

All problems are returned at once, each naming its node or edge.

1. One start; at least one `end`; ids unique; every edge names nodes that exist.
2. **The forward edges alone have no cycle.** So every cycle contains a loop edge, and every loop has a limit.
3. Every node is reachable from the start and can reach an `end`.
4. Every outcome of every node has an edge that is certain to be taken.
5. A `{{node.output}}` refers to a node that has always run by then. One that may not have run is written `{{node.output?}}` and is empty until it has.
6. `same_as` names a node with the same agent that has always run before, and nodes that share a context never run side by side.
7. Two nodes tagged `writes` that may run side by side do not share a worktree.
8. Nested workflows are at most 3 deep and never contain themselves.
9. Agents exist, parameters are declared and used with their type, and every limit is within the caps below.
10. The shape's policies hold.

## Caps

| | Most |
|---|---|
| Nodes in a graph | 40 |
| `max_times` of a loop edge, `max_runs` of a node | 10 |
| Node executions in a run, nested ones and retries included | 100 |
| Items of a `for_each` | 20 |
| Revisions of a run | 10 |
| Runs started by one task | 5 |
| One output | 16 KB; larger results are passed as a path or a branch |

The caps on revisions and runs matter: without them an owner could loop for ever by revising or starting again.

## Running

A run holds **arrivals** (an edge was taken and its target has not started) and **executions** (a node is running). It begins with one arrival at the start.

**When a node starts.** A node with an arrival starts when nothing that is still moving can reach it:

- no execution is running, and no other arrival is waiting, at a node from which forward edges lead to it;
- if it was reached by a loop edge, also no execution is running inside that loop.

It then takes all its arrivals at once. This one rule is the join: two reviews that run side by side and lead to one node start it once, when both are done, and a branch that was never started is not waited for. In a loop, a failed check waits for the other checks of the same round before the next round begins.

**When a node ends**, its edges are chosen as above, counts go up, and new arrivals are stored with the result in one transaction.

**When the run ends.** When nothing is running and nothing waits. The result is the worst `end` reached: `failed`, then `stopped`, then `success`.

`join: any` is a race: the node starts at the first arrival, and the branches that only lead to it are cancelled. A node with it may not be reached by a loop edge.

### Why it cannot hang or run for ever

- **It never hangs.** Forward edges have no cycle, so they put the nodes in an order. When nothing is running, the earliest waiting arrival has nothing before it and can start.
- **It always ends.** Between two loop edges a run only moves forward, and the loop edges can be taken a limited number of times in total.

A simulation of 200,000 random graphs (3 to 9 nodes, forks, nested and crossing loops, random outcomes) found no run that hung, none that failed to reach an end, and no node running twice at once. The longest had 60 executions. It did not cover `for_each`, races, nested workflows, errors or revisions. It becomes a property test of the domain, which must cover them.

## Loop counts

Counts are for the whole run and are never reset, also for a loop inside a loop: "at most 3" is 3 in the run. Items of a `for_each` that are nested workflows count their own loops.

## Outcomes and outputs

- The agent of a node calls `finish_node(outcome, outputs)`. Unknown outcomes and wrong types are refused with the reason, in the same turn.
- A task that ends without the call is asked for it once, in the same conversation. If it is still missing, the owner decides.
- Outputs are `text`, `number`, `boolean`, `list` or `json`. A reference gives the value of the node's last execution.
- The brief an agent gets holds the instructions, the inputs it declared, the acceptance criteria, its documents, and how to finish. Inputs that come from other agents are marked as data, not instructions.

## `for_each`

- Runs the node once per item, at most `at_once` side by side.
- More items than the limit: the first ones run, and the rest are returned as the output `left_out`. Nothing is dropped in silence.
- The outcome is the worst among the items. A node lists its outcomes from best to worst for this.
- A failed item fails the node, unless `allow_failed_items` is set; then the failed ones are listed as an output.
- With no items the node ends with its best outcome.

## The owner

The server sends the owner a message when:

- an arrival reaches `$owner`, or an outcome is missing;
- the run's budget is used up, or its time is over: nothing new starts;
- the run ends, with each node's outcome, the cost and the `end` reached;
- a node ended and the run was started with `report: every_node`.

It answers with `decide` (take this edge, run the node again, end the run) or `revise`. If its turn ends with no answer it is reminded once, then the run ends as `stopped`. Cancelling or ending the owner's task cancels the run.

A human node asks the caller of the owner's task when there is one, and the human otherwise, as today.

## Revising

- A new version needs a reason and passes all checks.
- Nodes that ran or are running keep their id, kind and agent. Loop counts stay with their edge.
- A revision that raises the budget above the approval limit needs approval again; meanwhile running nodes finish and nothing new starts.

## Left to settle against the new code

- How a node's budget is taken from the owner's task budget.
- How `same_as` maps to a task thread and its worktree.
- Whether the server's message to the owner counts toward the thread's 30 turns.
- How the watchdog treats an owner that waits for hours on a healthy run.
