# W4: the engine

The server runs a stored shape for the agent that started it. Read [semantics.md](semantics.md) first: it says what happens; this says how. What decides the next step is already written as pure functions in `domain/model/run*.ts`, and the engine adds no rule of its own to them. The tool for agents, its gate rules and the prompt block are W5, so in this epic only tests and use cases start a run.

## The parts

**A run** belongs to an owner: an agent in a task. Starting one from a conversation that is not a task is refused, with the advice to create one.

**An attempt** is one row of work the engine has to do: a node, its execution number, the item of a `for_each` if any, and the try (after an error). The domain says that an execution is running. The attempt says how far the engine is with it:

| Attempt | Means |
|---|---|
| `waiting` | Due, and not handed out yet: a limit was reached, or it comes next. It has the reason |
| `running` | It has a task, a nested run, a question or a message to the owner |
| `held` | The owner has to decide, and was told why |
| `ended` | With an outcome and outputs, or an error |

Attempts are never deleted. With the run and its graphs they are the record of what was executed.

## Tables

One feature migration, version 32 (31 is the core's mark of taint).

| Table | Holds |
|---|---|
| `workflow_runs` | Owner agent, owner task, shape and version, how it was made (`used`, `adapted`, `drawn`) and from which shape, parent run and attempt, status, result, budget, domain state as JSON, a counter for each write, start and end |
| `workflow_run_graphs` | One row per revision, never changed: graph, parameters, the shapes it nests with their versions, who, why and when |
| `workflow_run_attempts` | The rows above: task, nested run, question or message; outcome, outputs, error; cost, start and end; whether the owner was reminded |

Status of a run: `open`, `ended` or `canceled`. A nested shape is fixed to its version when the run starts, so changing it later does not change a run that goes on.

## `advance-run`

One use case for one run. It can be called at any time, by anybody, twice at once, and after a crash at any point: each step reads the state again and writes it with the run's counter, and a write that comes second does nothing.

1. **Is it over?** When the owner's task has ended, the run is canceled.
2. **Collect.** For every running attempt whose task, nested run or question ended, tell the domain: finish, fail, hold, or try again.
3. **Start what is due.** Ask the domain, and store an attempt as `waiting` for each.
4. **Hand out** each waiting attempt. The gate is asked first, since it is asynchronous. Then one transaction checks that the attempt still waits, creates the task and stores its id. So a node never runs twice, and a task never exists without its attempt.
5. **Tell the owner** what needs it, in the same transaction that notes that it was told.
6. **End.** When the domain says the run is over, store the result and send the report. That releases the owner's task.

A timer calls it for every open run when the server starts and every 2 seconds. Runs are advanced one after another, a slow one does not overlap with itself, and an error in one run is logged and does not stop the others. After five errors in a row the owner is told and the run ends as `stopped`.

## Agent nodes

- A task below the owner's task: parent and team as when the owner creates one itself; the repo that the owner's task names, for an agent that has `workspaces:`, and its own repo for any other; effort from the node, and `notifiesCaller: false`.
- **Brief:** first line `Workflow: <name>`, then the step, the instructions, the inputs (marked as data of another agent), the acceptance criteria, the documents, and how to end. On a second try also the error of the first. On a later round also that it is round N.
- **Ending:** `finish_node` checks the outcome and the outputs at once, so that the agent can correct them in the same turn, and stores them. The task then ends as any task does. What was stored counts even when the task fails afterwards.
- **No `finish_node`:** while nothing is stored, the feature holds the task open. Once its thread is quiet the engine asks for it there, one time. If it is quiet again without it, the hold is released and the owner decides, with the agent's last words.
- **Error:** a failed task is tried again as often as the node says (1 when it says nothing), except when its budget was spent. Then the domain's error edge, or the owner.
- **Canceled by someone:** held for the owner.
- **`timeout`:** a task that runs longer is stopped by the engine, which is an error of the node and is tried again like one. Time in which it waits for a person does not count: the clock starts again with the answer.
- **A list of agents:** the one `start-run` names for the node, or the first. The run's own graph holds the one that was chosen.
- **The agent asks something:** the question of such a task reaches nobody by itself. The engine sends it to the owner, who answers with `reply_task`. An `ask_human` goes to the human as always.
- **Side effects of the gate.** It is asked with the same facts as the owner's own `create_task`, the thread included, because taint counts only then. A refusal because of open tasks leaves the attempt `waiting` with that reason. `ask`, and any other refusal, hold it for the owner. Starting it again through the owner's tool is then an action that the human can approve.

## Nodes of the owner, and of people

- **`$owner`:** a message in the owner's thread with the brief, ended with `finish_node`.
- **`human`:** the question goes to the human with the outcomes as options, or to the caller of the owner's task when that is an agent or an outside session. An answer that is exactly one option ends the node by itself. Anything else is given to the owner, which says what it means and cannot choose against an exact answer. One question at a time in a run.
- **An answer to the engine wakes nobody.** Today the answer to a question is a message to the agent that asked. Here the owner would wake to read "approve" and might do the next step itself. So the core learns a question that is asked quietly: for the human a `quiet` question, for a caller a quiet `input-required` on the owner's task. The answer is stored and announced as always, and no message is sent; the engine reads it at its next tick. The owner is only woken when the answer names no outcome clearly.
- **While a quiet question is open** the owner's task shows `input-required` to its caller, other steps of the run go on, and a question that the owner itself asks comes after it: one question at a time in a task.
- **Who is asked:** the caller when it is an agent or an outside session that gets the task's notices, or when the owner's task is a step of an outer run (the outer engine tells its owner, who answers with `reply_task`). Otherwise the human, also for an eval's task.
- **Taken back:** when the run is canceled or stops, on `decide end`, and when the human decides the open step. The owner may not decide an open step otherwise, nor take another outcome than a clear answer gave.
- **Closed without an answer** (dismissed): the step is held, and its owner may decide `again` or `end`, not `take` or `skip`: an approval that nobody gave must not come from an agent. The human may decide anything.
- **Money and hours:** once the budget is used up a question is still asked if an edge of the step leads to an end, directly or over further `human` steps. After the `hours` none is asked, and an open one ends with the run when nothing else goes on. Without `hours` a run waits for the person as long as it takes.
- **Held:** one message that says what happened and what the owner may do: `decide` or `revise`.
- **Reminder:** when the owner's thread is quiet, no work of the run goes on, and something still waits for it, it is reminded once. Quiet again: the run ends as `stopped`.
- **Turns:** a thread has 30. When 3 are left the run ends as `stopped`, so that the owner can still report.

## Budget

- A run has the budget it was given, or none of its own. What is left is the smaller of its own rest and the rest of the owner's task.
- A tenth of what is left is kept for the owner's turns.
- A node gets its `budget_usd`. Without one it gets an equal share of what is left among the attempts that wait at that moment; what it does not use comes back. Without shares the first of two reviews would take everything.
- Under 5 cents, or after the `hours` of the run, nothing new starts, and the owner is told.
- A nested run has its parent attempt's budget. Its executions and every second try count toward the cap of the outermost run.

## Nested runs and `for_each`

A `workflow` node is a run of its own with the same owner, and adds no depth of tasks. Its messages to the owner say which run they are about. Its end is the outcome of the node. One that ended as `stopped` without reaching an end is an error of the node. Each item of a `for_each` is an attempt of its own.

For `for_each`:

- The node's `budget_usd` is for the whole list: each item gets its part. Retries are for each item.
- A step that is held is decided with its `item`, 1 for the first: `take`, `again`, `fail` or `end`. `finish_node` of an item of the owner names it too.
- `{{item}}` and `{{item.field}}` are put into the instructions only for a list the caller gave. An item that an agent wrote is data, so its place says where to read it.
- The tries of an item go on counting when its owner runs it again, so that each attempt stays its own.
- An answered item waits for a free place before anything follows from its task.

## Taint

A thread is tainted today only by a message from a source, and a task does not pass it on. A task gets a mark that the same check reads. The engine sets it on the tasks of a tainted owner, and on the owner's task when a tainted node returns. Ordinary `create_task` does not change here.

## What the parts of the core do not do by themselves

- `postServerMessage` announces its message at once. Inside a transaction of the engine, send the message and announce it after the commit, as `ChangeTasks` does.
- `check-task-creation` does not know a requested budget, an effort or `notifiesCaller`; the engine adds them, and never gives more than the budget it answers.
- An agent may call `update_task completed` and start a run in the same turn, in either order. The second of the two is refused.

## Use cases

`start-run`, `advance-run`, `finish-node`, `decide-node`, `revise-run`, `cancel-run`, `list-runs`, `get-run`. `start-run` takes a shape with parameters, a shape with a changed graph, or a graph. The last two first define an ephemeral shape, so every run has one. It returns every problem at once: of the graph, of the values, of each node at the gate. At the start:

- A node that the gate refuses for good is a problem. One that wants an approval, or that only has to wait, is not: the run starts, and the node is held or waits when it is due.
- The run needs a limit in money: its own budget, `limits.budget_usd`, or the rest of the owner's task. Without any of them the start is refused and asks for one.
- The smaller of them, with what the open runs of the same task may still spend, is compared with the approval limit ($10). Above it, and for the shapes that semantics.md names, `start-run` answers that it needs an approval and why, and starts only when told that there is one. A budget that the human gave the owner's task is that approval, and so is one from an outside session that may decide approvals.

Ephemeral shapes expire when the timer sees that their top task ended. One that an open run has, or may still nest, waits for that run: a subtask can outlive the top task. Nothing is deleted. An expired shape is neither started nor listed for agents; the human reads it by id, and `get-run` gives every graph that a run had.

**Revising.** `revise-run` takes the whole new graph, values or a budget, each only when it changes, with a reason. The owner in its task or the human revises an open run, outermost or nested. What happened since the last tick is collected first; a refused revision keeps that and nothing else. The gate is asked between two transactions: when the second finds another revision of the run than the one read, all is prepared again on the run as it is, at most three times, and then the call is refused because the run changed meanwhile. The rules of `semantics.md` hold: a node that the run has used cannot be removed, and a value that the run has cannot be replaced. The gate is asked for the agents of new places, nested versions are fixed anew when a graph is given, and new steps are refused when no execution is left. A budget is raised only as far as the owner's task has money. An agent that raises one above the approval limit, or newly nests a shape that needs approval, gets `approval`, and until then the run goes on as it is. What waited for a used-up budget or hours asks again, below the revised run too; money added to a run is also added, in equal parts, to the nested runs below it that ran out.

**Money of a nested run.** A nested run is raised only as far as every run above it has money that is neither spent nor promised: what its open steps may still spend, as the engine counts it when it shares a budget (the rest of a task's budget, and the rest of an open nested run's). Otherwise the revision is refused, and the problem names the outermost run that lacks money, which is the one to raise first, and how much is missing once those below it are raised by what they lack. The same bound holds for money that reaches nested runs when a run above is raised: each gets at most what its parent has free, plus what it had spent past its own budget, which is counted already. So the outermost run of a task, with everything below it, is bound by its own budget, which is the one the approval is about; only steps that already run may pass it. The tenth kept for the owner's turns is not held back here. A run without a budget of its own bounds nothing; the rest of the owner's task still does. A budget that is lowered is not taken back from the nested runs that already have theirs.

**The quiet owner.** Only the outermost run gives up on an owner that does not act; a nested run never stops for that by itself.

**Looking up runs.** `list-runs` and `get-run` show a run to the owner's agent in its task, to the agents and sessions that the task and those above it came from, and to the human; for anybody else it does not exist, and is not counted. Items count from 1, as in `decide-node`.

`same_as` on a node of another agent than the owner starts a new conversation, and the brief says which branch to go on with. W8 decides whether more is needed.

## What the core lacks

| What | Why |
|---|---|
| The mark of taint on a task | Above |
| The gate's answer to "may this agent create this task", with the rule, without an error | The engine has to tell "wait" from "never" |
| Whether a thread is quiet | Reminders, and the missing `finish_node` |
| A sender that is not an agent and not the human | So that the owner does not take the engine for a person |
| An owner cannot end its task while a feature holds it, and is told why | `holdsTask` stops only the automatic end |
| A question whose answer wakes nobody | So that the owner does not act on an answer that the engine acts on |
| `onStart` may return how to stop | A timer that outlives the server's shutdown writes to a closed database |

## Slices

| | What | After |
|---|---|---|
| 4a | What the core lacks | W2 |
| 4b | The three tables and their repository | W2 |
| 4c | Pure: the brief, the shares of a budget, the messages to the owner, the report | 4b |
| 4d | `start-run`, `cancel-run` and the wiring | 4a, 4b |
| 4d2 | `finish-node`, `advance-run` with agent nodes, tries, the timer | 4c, 4d |
| 4e1 | `$owner`, held nodes, `decide-node`, reminders, turns | 4d2 |
| 4e2 | In the core: questions whose answer wakes nobody | 4a |
| 4e3 | `human` nodes | 4e1, 4e2 |
| 4f | Nested runs, `for_each`, `revise-run`, expiry, `list-runs`, `get-run` | 4e3 |
| 4g | The whole with scripted agents on the real stack; random graphs with a crash after every write | 4f |

## How we know it works

- Random graphs run through the engine with scripted agents end like the same graph in the domain's own simulation, with the same order of outcomes.
- Stopping the server after any write and starting it again gives the same result, no task twice and none lost.
- Two calls of `advance-run` at once create each task once.
- A run is found complete afterwards: every attempt with its task, outcome, cost and times, and every version of its graph.
