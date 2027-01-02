# 0230. Three builder tasks at once

- Status: accepted
- Date: 2027-01-02
- Changes: `max_concurrent_tasks` of `builder` ([0067](0067-delegation-guards.md), [0076](0076-dev-agent-roster.md))

## Context

`builder` takes tasks from every lead and every outside session, and worked on two at once. Stored task events of 2027-01-02, up to about 14:20 UTC, show that it is the one agent others wait for: 36 of its 92 tasks waited more than 2 minutes to start, the longest 30 minutes, about 470 minutes in total. No other agent had a wait over 2 minutes that day. The server never ran more than 3 turns at once, under its limit of 4 (`--parallel`), so the builder's own limit was what held the tasks.

On the same day 41 of the 92 tasks reached the 15 minute turn limit ([0116](0116-task-timeout-resume-once.md)) at least once, on a machine with 6 cores that also runs other work.

## Decision

`max_concurrent_tasks` of `builder` goes from 2 to 3. `--parallel` stays at 4.

## Consequences

- A third builder task starts at once instead of waiting.
- Three builders leave one turn for every other agent. Raising the builder to 4 needs a higher `--parallel` too.
- More work shares the same cores, and full test runs still go one at a time ([0211](0211-one-full-suite-and-a-docs-check.md)), so turns may get slower. Compare waits and timeouts after a day: if timeouts rise, go back to 2 or look at the turn limit and the size of builder tasks first.
