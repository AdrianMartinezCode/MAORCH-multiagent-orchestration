# How a workflow graph is checked and run

The exact rules behind the [design](design.md). They belong to the domain and depend on no database, model or agent. Where this file is more precise than the design, this file wins. It was corrected on 2027-01-01 after an independent review of both files; [what the review changed](#what-the-review-changed) is at the end.

## Edges

An edge has `from`, `to` and what takes it:

| `on` | Taken when |
|---|---|
| an outcome of the node | the node ended with it |
| `error` | the node failed after its retries |
| `exhausted` | a loop edge of this node was due and has been taken `max_times` already, or its target has reached `max_runs` |
| `unchanged` | a loop edge was due, and the `list` output it names holds the same findings as in this node's previous execution, compared with the normalised key that verification loops use today (`findingKey`) |

- A **loop edge** is an edge with `max_times` (1 to 10). It leads back: its target leads to its node by forward edges, or is that node. A loop edge into a `join: all` also needs that join on every path from the start to the node the edge leaves, or to leave the join itself: otherwise a loop could start a join whose branches never arrived. Every other edge is a **forward edge**.
- `to` may be `$owner`: the run stops there and wakes the owner to decide.
- An `error` without an edge goes to `$owner`. `exhausted` needs an edge wherever a loop edge leaves.
- An edge is counted by `from`, `to` and `on`, so drawing it again does not reset its count.
- Several edges on one outcome are all taken: that is how branches start.
- `max_runs` limits how often a loop may lead into a node, so it is allowed only on a node that a loop edge enters.
- `when` narrows an edge. If every edge of an outcome has a `when`, one more edge with `else: true` is required, and it is taken when none of the others is. An `else` beside an edge with no `when` would never be taken, so it is a problem.

## Checks before a graph is stored or started

All problems are returned at once, each naming its node or edge.

1. One start; at least one `end`; ids unique; every edge names nodes that exist.
2. **The forward edges alone have no cycle.** So every cycle contains a loop edge, and every loop has a limit.
3. Every node is reachable from the start and can reach an `end`.
4. Every outcome of every node has an edge that is certain to be taken.
5. `instructions` and `acceptance` may use parameters only. Results of other nodes arrive as `inputs`, which are marked as data. An input names a node that has always returned by then; one that may not have is marked optional and is empty until it has.
6. `same_as` names a node with the same agent that has always returned before, and nodes that share a context never run side by side. Nodes of `$owner` all share one context, and the server runs them one at a time.
7. Two nodes tagged `writes` that may run side by side do not share a worktree.
8. Nested workflows are at most 3 deep and never contain themselves.
9. Agents exist, parameters are declared and used with their type, and every limit is within the caps below.
10. A node where side-by-side branches meet says how it joins: `join: all` or `join: some`. They meet at a node when no single other node lies on every way from both to it, so nodes after a join need no `join`. Neither does a node that forward edges enter from fewer than two nodes: a loop edge starts its target without a join.
11. With the policy `check_writes`, a node tagged `writes` is always followed by one tagged `checks`. It is the only policy in the first version.

**When a node has always returned before another.** Node X has always returned before node T when one of these holds:

- without the edges of X other than `error`, no path leads from the start to T;
- T is a `join: all`, and a fork without which T cannot be reached starts a branch on which X lies on every forward path to T. The fork's edges have one outcome and no `when`, and no other branch of the fork leads to X. Since the join starts only when no branch turned away, each of its branches arrived;
- X has always returned before some node that has always returned before T.

## Caps

| | Most |
|---|---|
| Nodes in a graph | 40 |
| Edges in a graph | 200 |
| Outcomes of a node | 10 |
| `max_times` of a loop edge, `max_runs` of a node | 10 |
| Node executions in a run, nested ones and retries included | 100 |
| Items of a `for_each` | 20 |
| Revisions of a run | 10 |
| Runs started by one task | 5, and their budgets count together for approval |
| Retries of a node | 3 |
| One output | 16 KB; larger results are passed as a path or a branch |

The check runs in the server's only thread; the caps on nodes, edges and outcomes keep it quick. A graph with more edges or outcomes is told only its limits until it has shrunk.

The caps on revisions and runs matter: without them an owner could loop for ever by revising or starting again.

## Running

A run holds **arrivals** (an edge was taken and its target has not started) and **executions** (a node is running). It begins with one arrival at the start.

**When a node starts.** A node with an arrival starts when nothing that is still moving can reach it:

- no execution is running, and no other arrival is waiting, at a node from which forward edges lead to it;
- if it was reached by a loop edge, also no execution is running at any node that its own forward edges lead to.

A node that waits for its owner's decision counts as running. So does one that waits for an answer or an approval.

It then takes all its arrivals at once. That is the join, and the node says which kind:

- **`join: some`**: start with whatever came. For a `fix` that collects the findings of two reviews.
- **`join: all`**: start only if no branch turned away. A branch turned away when a node that could have led here ended and took edges that no longer can. The arrivals are then dropped. For a `merge` that needs both reviews to pass. A node whose arrival was dropped then counts as turned away from everything after the join that its other edges do not lead to.

A drop leaves the marks at the join in place, so a loop that comes back through one branch does not start the join without the other. The marks that a drop made elsewhere go when that join does run.

A branch that was never started is waited for by neither. `end` nodes are always `some`.

**When a new round starts.** When a node that was reached by a loop edge starts, everything left from earlier rounds is removed: forward arrivals, and the marks of turned-away branches, that came from nodes its forward edges lead to. A `pass` from round 1 therefore never counts in round 2.

One thing outlives the round: work from outside it that went into a node that turned away, and that nobody will do again. When the round removes a mark that N had at a join T, follow back what started N's executions, then what started those, and so on. Look only at executions that began after T last did: what came before had reached T by then. Look at all of them, not only the last of each node, since a node may have taken in outside work some rounds ago.

- at the loop's target, stop: the round does that work again;
- at a node P outside the round, which the loop's target does not lead to, stop. P had started a node E inside the round. P now counts as turned away from T until E runs again, unless another edge that P took leads to T.

Without this, T could start with P's work missing.

A round also gives back what a drop took. When its loop leads back to a `join: all` that dropped its arrivals and has not run since, the join gets back the arrivals from nodes outside the round: their work is done and nobody will do it again. So when `a` fails, `b` passes, and a repaired `a` passes in the second round, the join starts with both.

**When a node ends**, its edges are chosen as above, counts go up, and new arrivals are stored with the result in one transaction.

**At the cap on executions** no further node starts. Its arrivals stay where they are, so nothing behind them starts as if it had run. `end` nodes are still reached. If the human raises the cap while something still runs, the waiting nodes start.

**When the run ends.** When nothing is running and nothing waits, or all that waits is held back by the cap; then the run is `stopped`. The result is the worst `end` reached: `failed`, then `stopped`, then `success`. A run that reached no `end`, because every join dropped its arrivals, is `stopped`, and the owner is told which joins dropped what.

An `end` has a name, a result and, when needed, outputs.

### Why it cannot hang or run for ever

- **It never hangs.** Forward edges have no cycle, so they put the nodes in an order. When nothing is running, the earliest waiting arrival has nothing before it and can start.
- **It always ends.** Between two loop edges a run only moves forward, and the loop edges can be taken a limited number of times in total.

A simulation of 300,000 random graphs (3 to 9 nodes, forks, nested and crossing loops, both joins, random outcomes) found no run that hung, none that ran for ever, and no node running twice at once. The longest had 54 executions; 776 reached no `end`. Both graphs the review broke the first rules with now run correctly. It did not cover `for_each`, nested workflows, errors, owner decisions or revisions. It becomes a property test of the domain, which must cover them.

## Loop counts

Counts are for the whole run and are never reset, also for a loop inside a loop: "at most 3" is 3 in the run. Items of a `for_each` that are nested workflows count their own loops.

## Outcomes and outputs

- The agent of a node calls `finish_node(outcome, outputs)`. Unknown outcomes and wrong types are refused with the reason, in the same turn.
- A node whose conversation has gone quiet without the call is asked for it once, in the same conversation. Quiet means what it means for a task today: no message in progress, no open question or approval, no open subtask of its own, and nothing that holds the task, such as an eval run. If it is still missing, the owner decides.
- Outputs are `text`, `number`, `boolean`, `list` or `json`. An input gives the value of the node's last execution, or with `rounds: all` a list with one entry per execution.
- A `workflow` node ends with the name of the `end` it reached and returns that end's outputs. Ends may return different ones, so an output that the reached end does not give is missing, and a node that requires it is held for the owner. The size cap was applied where each value was made.
- A missing value counts as empty: `empty` is true for it and every other comparison false.
- The brief an agent gets holds the instructions, the inputs it declared, the acceptance criteria, its documents, and how to finish. Inputs that come from other agents are marked as data, not instructions.

## Nested workflows

A `workflow` node gives the parameters of its shape in `with`: a fixed value, a parameter of its own graph, an output of an earlier node, or the item of its `for_each` (or one field of it).

A parameter of type `list` may have `min_items`, a whole number from 1: the fewest items a value of it may have. A `default` or a fixed `with` with fewer is a problem of the shape, and a run that is given a shorter list, or whose nested node fills one with a shorter result, does not start.

A parameter that was filled from an output or an item is data that an agent wrote. In the instructions of the nested workflow it is not put into the text: its place says "see the input `name`", and it arrives as an input, marked as data. The same holds when it is passed on to a further nested workflow.

Such a parameter may choose the agent of a node only when its declaration lists the `allowed` values, so that a result cannot send work to just any agent. The same holds for a node's `effort`.

An object in `with` that has a field of a reference, but is not exactly one, is a problem: it is most likely a typing error.

## `for_each`

- Runs the node once per item, at most `at_once` side by side. The node is one execution in the run: it starts once, ends once, and its edges are taken once.
- More items than the limit: the first ones run, and the rest are returned as the output `left_out`. Nothing is dropped in silence.
- It returns `results`, a list with the item, outcome and outputs of each, in the order of the items. The 16 KB cap holds for each output of each item, not for the list.
- The outcome is the worst among the items. A node lists its outcomes from best to worst for this.
- A failed item fails the node, unless `allow_failed_items` is set; then the failed ones are listed as `failed_items`, and the outcome is the worst of the others, or `error` when all failed. Either way the items that already run finish, and after a failure that is not allowed no new one starts.
- With no items the node ends with its best outcome.
- Each item counts as one of the run's 100 executions. An item that would pass the cap is not started: it goes to `left_out`, and the run is marked as cut short. When the cap left out every item, the node fails: nothing was done.
- An item that waits for an answer or an approval is held on its own and gives up its place; the others go on. Released, it waits for a free place. When an item has no outcome, the owner decides for that item: an outcome with its outputs, run it again, or count it as failed.

## The owner

The server sends the owner a message when:

- an arrival reaches `$owner`, or an outcome is missing;
- a node's agent asks something that its brief does not answer;
- a node's task was cancelled. A cancelled node is never retried on its own;
- the run's budget is used up, or its time is over: nothing new starts;
- the run ends, with each node's outcome, the cost and the `end` reached.

The usual "task completed" message is not sent for node tasks: the run has already taken note of it.

It answers with `decide` (take an outcome, run the node again, skip it, end the run) or `revise`. Taking an outcome takes all its edges that do not lead to `$owner`, with their `when` and `else`, so a fork stays whole. When the node returned no outputs, the owner gives them with the decision. If its turn ends with no answer it is reminded once, then the run ends as `stopped`. Cancelling or ending the owner's task cancels the run.

### A start outside a task

- A `start` in a thread that is no task opens a task of the same agent and starts the run in it. Only a turn that answers the human or a schedule of this server may do it. An approval or an answer of the human counts by the message the turn that asked was answering, so an agent's or an outside caller's request does not become the human's by being approved. Another agent, an outside caller and a webhook are refused and told to use `create_task`, as is the thread of a task that has ended.
- The task is asked for by the human, with the thread's taint, the agent's own workspace and project, and the agent's `max_budget_usd`. Its input quotes the message that asked, as data. Every check and approval of an ordinary start holds, with this task in the place of the owner's. The task, the run and its first message are written together, so a start that is refused, fails or waits for an approval leaves no task. The first step of the owner is in that first message.
- Such a `start` may take `workspace`, the repo as `create_task` takes it: the task gets its top, if the gate's `workspace_allowed/2` lets the agent work there, and the run takes that repo's project, so it sees that project's, the plugins' and the global shapes, and no ephemeral shape of the conversation. A name or id that means a shape of the conversation's project, with none of the repo's project under it, is refused. In a task only the task's own repo is accepted: the repo of a run is that of its task.
- One message opens one task. The task records the message the turn answered, and a second `start` for it, as by a turn that is run again, answers with the task and the run it already has. Two firings of a schedule are two messages.
- When the task ends, the server tells its agent once in the conversation, which answers with the result in a few lines and starts nothing: a message of the server cannot open a task. Questions of the task go to the human as for any task the human asked for.
- From the conversation `check`, `list`, `get`, `help` and `status` work. `define`, `revise` and `cancel` do not: the run is revised and cancelled from its task, and the human can cancel the task.

### Nodes of the owner

A node with the agent `$owner` is **not a task**. An agent cannot give itself one, and it would lose its conversation, worktree and grants. It is a message in the owner's own thread, ended with `finish_node`. Inside it the owner may create ordinary tasks, as `onboard-repo` does to try out agents that did not exist when the run began.

These turns count toward the 30 that a thread may have. The server keeps 3 of them for the final report and ends the run as `stopped` before they are used.

## Human nodes

With `asks: caller`, the default, they ask the caller of the owner's task when there is one, and the human otherwise, as today. With `asks: human` they always ask the human, never the caller: for a decision that an agent or an outside session may not take for them. A nested run keeps it. The answer has an outcome (the option), `choices` when several may be picked, and `text`. A reply that matches no option goes to the owner, which says what it means. A run asks one question at a time.

## Permissions and limits

- At `start` the gate is asked about every node. Depth, a cycle of agents, an agent that does not take tasks from this owner, and a missing budget refuse the start with their reason: waiting would not change them.
- When a node is due, the gate is asked again. At the open-task or concurrency limit the node waits, and `status` says why. If the gate wants an approval, it is asked for on the run.
- The engine looks at every open run when the server starts and every few minutes, so that a run whose node is due never waits unseen.
- A run above the approval limit needs the human. A budget that the human gave the task itself is that approval, and so is one from an outside session that the human lets decide approvals. This needs a `budget_usd` on `create_task`; a number in the text of the request does not count.

## Shapes written by agents

- A shape that an agent makes is ephemeral unless it asks for a persistent one. An ephemeral shape is seen only inside the tree of tasks it was made in, and expires when the top task of that tree ends: agents can no longer see or start it. **It is never deleted**, and neither are its runs. Cleaning up worktrees or ending a task does not touch these records.
- A persistent shape cannot nest an ephemeral one, which would expire. `persist` refuses it and names the nested shapes to make persistent first.
- An agent cannot make a shape persistent under a name that a wider scope already has. The human can. Ephemeral shapes are found by id, never by name, so they cannot stand in for another shape.
- An agent makes new versions only of shapes that agents made: its own ephemeral tree's, or persistent ones of its own project. The rules for making a shape persistent hold for a new version of a persistent one too: no tainted thread, and no ephemeral shape nested. Shapes of MAORCH, a plugin or the human are copied under another name.
- An agent can only make persistent what it can see, so not a shape that has expired. The human can.
- The server starts its own workflows by their full name, such as `global:eval-investigate`: only a shape marked `system`, in its active version, and only in a top task without a turn or a run that the server itself made for the agent that will own it. Every check of an agent's start holds except those about the starter's own powers and approvals, and the budget is the task's. The server cannot wait for the gate inside that transaction, so every step of such a run is the owner's. The run records the server as its starter. No tool, route or command reaches this start.
- Agents with special powers (`manages_tasks`, `manages_plugins`, `runs_evals`) run shapes that came from MAORCH or the human, and shapes they made themselves. Any other shape needs approval, ephemeral or not. This holds for every shape nested inside as well.
- A tainted owner passes the taint to its nodes, a tainted node passes it back, and a tainted thread cannot make a shape persistent, not even later from one of its runs.

## Revising

- A new version needs a reason and passes all checks. A parameter without a value takes the one given for it, or its default, also when the revision only makes it required.
- A revision keeps the versions of nested shapes. A nested node that the run already had, with the same `shape`, keeps the version the run uses, with everything nested below it; a node that is new, or names another shape, takes the latest. The graph is checked against the kept versions. A run holds one version for each name in a graph, so a new node that names a shape a kept node already uses gets the kept version. This holds for the owner, the human and a nested run alike.
- Nodes that ran, are running or have an arrival keep their id, kind and agent. An active node also keeps the outcomes and outputs it was told of, and its `for_each`. The start stays. An end that was reached keeps its name and result.
- An agent cannot raise `max_times`, `max_runs` or `max_executions`; the human can. It may draw a new loop, so a limit can be got round by removing and drawing again; the caps on executions and revisions are what bounds the whole run. Leaving out the `max_runs` of a node that no loop enters any more raises nothing.
- Counts stay. They belong to `from`, `to` and `on`, so an edge that is removed and drawn again goes on counting where it was.
- Marks stay when their two nodes exist and the first still leads to the second by forward edges, but go when an edge that the first took now leads there and its work is still on the way: with a node that runs, or with an arrival that waits. The edge whose work was lost, into the node or join that the mark goes with, does not count as one. The edges that a node took stay taken. A branch that turned away before a join existed is not counted against the new join: its owner saw that when it drew it.
- A revision cannot take a branch away from a `join: all` in silence. Take every node that runs, has an arrival, or ran since the join last started. If it led to the join by the old graph, it must lead there by the new one, unless the revision makes the join `some`. Otherwise it is refused, for the human too, and the problem names the nodes and the join and says both ways out. To go on without a branch that is stuck, make the join `some`. Removing the join itself is allowed: nothing then starts as if the work had come, and whoever removes it says so. The rule asks for more than it strictly needs, on purpose: working out which redrawn branch still carries whose work kept leaving cases out.
- Because of that, and because a node may run that the first graph did not have, a required input can turn out to have no value when its node is due. Then the node does not start, and the owner decides.
- A revision that raises the budget above the approval limit needs approval again. Until it is given, the run goes on as it is, within the budget it already had.

## Left to settle against the new code

- How a node's budget is taken from the owner's task budget.
- `same_as` for agents other than the owner. Sessions and worktrees belong to a task's thread, and a finished task cannot be continued, so a new task has to be given the earlier one's session and worktree. No workflow of today needs it: they say "continue branch". It is built last, and left out if it turns out to be costly.

## What the review changed

| Review found | Change |
|---|---|
| A join started although one of its branches had been rejected | `join: all` and `join: some`, always written out |
| Results of an earlier loop round leaked into the next | Cleared when the round starts |
| A node waiting for its owner did not count as running | It does |
| `$owner` nodes cannot be tasks | They are messages in the owner's thread |
| An agent's shape could replace a default, or steer a more powerful agent | [Shapes written by agents](#shapes-written-by-agents) |
| Results of `for_each`, nested workflows and loops were lost | Defined |
| Waiting, cancelled, asking and denied nodes had no rule | Defined |
| Human answers were only an option | `choices` and `text` |
| The approval limit would add a question to every bug hunt, and could be split over several runs | A budget the human gave counts; runs of a task count together |
| `join: any` has no use today, and `unchanged` could not work on free text | The first is left for later; the second compares findings by key |
