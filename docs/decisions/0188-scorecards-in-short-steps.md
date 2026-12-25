# 0188. Scorecards in short steps, shared by identical requests

- Status: accepted
- Date: 2026-12-25

## Context

`GET /api/evals/scorecards` froze the whole server: with the Evals tab open, requests took 10 to 22 s and `/api/agents` got no answer in 4 s. ADR 0171 made the reads cheaper and took `git log` off the event loop, but the facts SQL of every target still ran in one synchronous stretch, and each overlapping request ran all of it again.

Measured on a copy of the live database (490 MB, 32 targets, 6 CPUs at a 1-minute load of 12 to 24): one request held the loop for 2.0 to 4.3 s at once, about 2.4 s of it CPU time. The facts SQL is most of that and the agent with the most tasks (542) takes a quarter to a third of it; `git log` is 0.6 s of waiting, not blocking. A covering index on `task_events`, on `turn_steps` and an index on `tasks (parent_task_id)` together saved about 25 percent of the CPU time, so no index is enough on its own.

## Decision

1. **Steps.** `scorecardsSteps` is a generator that yields after each read of the store. The route waits for the next turn of the event loop between two steps. `scorecardsView` runs the same generator to its end at once, so the CLI and the agent tool stay sync and the numbers come from one piece of code.
2. **Slices sized by time.** `scorecardFactSlices` reads the ids of the scored tasks, then their facts with the same SQL limited to some ids. A slice starts at 10 tasks, halves after a read above 40 ms and doubles after one below 20 ms, up to 50. A fixed size does not fit: a task costs 0.3 to 4 ms by its events and its tree.
3. **Shared runs.** `sharedRuns` lets a request join the identical one (same `target`, `bucket` and `since` as sent) that has not started to read the store. Once it reads, later requests share one new run, which starts after it. So any number of identical requests make at most one running and one waiting computation, and no answer is older than its request for anything in the store. Nothing is kept after a run ends.
4. **One `git log` start per turn of the loop**, still at most 8 at once: starting a process holds the loop for some ms.

## Rejected

- **A cache**, for the reason of ADR 0171: eleven tables feed the view, and a missed invalidation shows a wrong scorecard.
- **A worker thread.** It would free the loop fully, but needs a second connection and a worker entry point; short steps reach the goal without them.
- **The three indexes now.** They make the request shorter, not the stall short; they can be added on their own later.

## Consequences

- The slices are read at different moments, so a task that changes during a request can be counted in its agent's card and not yet in its team's. The next request shows both.
- Definition files and commits are read before the store, so a request that joins during the `git log` phase can miss an edit made in that phase (about 0.6 s).
- A request takes about as long as before when it is alone. Reading the definitions stays one step: 40 to 90 ms of CPU, about 280 ms the first time in a process.
- `GET /api/evals/labelling` is unchanged. It blocks for another reason: it reads the agent's definition from disk for every judged item.
