# W6: today's workflows as shapes

Each of today's eight workflows becomes a default shape, or more than one. The folders stay in use until the cutover (W7), so nothing here changes what runs today.

## Rules for all

- **Nothing is lost.** Each file of a folder is in the shape: as the instructions of a node, as a document, or as an edge, a limit or an option that says the same. The table at the end of this page names where each one went. What the server now does by itself (create tasks, pass the workspace, count rounds, retry) is left out of the texts, and only that.
- **The owner keeps what needs its judgement.** A step it does itself today is a node of `$owner`, in its own conversation. Each costs one of its 30 turns, so steps that follow one another with nothing in between are one node.
- **Work over a list** is a `for_each` with the limits of today.
- **A risky change gets two reviews**: a review is a `for_each` over the parameter `reviews`, one focus per review, with one by default.
- Every shape says `when_to_use` and `not_for` in the words an agent would look for.

## Texts as files

A default's JSON may hold `{ "$file": "<path>" }` in place of any text. The reader puts the text of that file there. The path is inside `defaults/`, of a markdown file, and never leaves the folder. So long briefs stay markdown that people can review. Only files of defaults may do this: not what agents or `import` give.

## The shapes

| Shape | Graph |
|---|---|
| `quick-change` | `build` (builder) → `review` (reviewer); findings once to `fix`, then `review` again; ends `reviewed`, `findings_left` |
| `dev-change` | `spec` (architect) → `approve` (human: approve, change; change back to `spec`, at most 3 times, then the end `not_approved`) → `build` → `review` → `fix` as above. A big or unfamiliar area: the owner starts it with a `scout` node in front |
| `verify-change` | `make` (builder) → `run_checks` (verifier) → `review` (reviewer); either one's `fail` goes back to `make`, which runs at most 3 times; then a human decides: accept with findings, or stop |
| `bug-hunt`, with `bug-hunt-package` inside | Below |
| `onboard-repo` | `prepare` (owner, returns the questions) → `explore` (scout, each question, at most 4) → `research` → `draft` (owner) → `challenge` (advocate) → `propose` (owner, asks the human; `denied` ends it) → `build` (owner) → `check_files` (human) → `land` (owner) → `evaluate` (owner, only if chosen) |
| `eval-review` | The steps of today; those of `eval-designer` are its nodes, the others the owner's |
| `eval-investigate`, `system` | The owner's nodes: `read` (intake and classify) → `measure` → `verdict`, whose outcomes are the four verdicts → `act` only for `confirmed` and `not_an_agent_problem` → `close` |
| `server-health` | `check` (owner) with the outcomes `healthy`, `act`, `hand_off` → `confirm` (human) → `act` (owner) |
| `step-scout`, `step-research`, `step-spec`, `step-build`, `step-review`, `step-debug`, `step-ui-check` | One node each. They are the box of steps of `adaptive-change`: to nest in a graph, or to copy the node from |

`adaptive-change` itself is not a shape: choosing steps is what drawing a graph is. Its rules for choosing and for changing a plan go into the two skills (W5).

`verify-change` checks one after the other, where today both run at once: a review of a branch whose tests fail is money for nothing.

### `bug-hunt`

1. `scope` (owner): settles scope, size, budget and fixing, asks the human only for what is missing.
2. `map` (scout) and `rig_check` (verifier) at the same time → `plan_crawl` (owner): writes `map.md`, returns the areas and the pages.
3. `crawl` (bug-crawler, each area, at most 8, 2 at once) and `crawl_pages` (ux-evaluator, each page task) → `second_round` (owner): returns what is left to try, or `enough` → `crawl_again` (at most 3).
4. `sort` (owner): merges duplicates, returns the tasks to prove and to judge → `prove` (debugger), `judge` (verifier) and `judge_pages` (ux-evaluator).
5. `rank` (owner): writes `bugs.md`, asks for the pick when the task does not give it. Outcomes `fix`, `find_only`, `nothing_found`.
6. `packages` (`bug-hunt-package`, each package that can start now, 2 at once) → `merge` (owner): merges what passed, returns the next packages; at most 4 rounds.
7. `final_check` (verifier), once `final_repair` (builder) and `merge_repair` (owner) → `look_at_fixes` (ux-evaluator, only with fixes of the UI) → `report` (owner).

`bug-hunt-package`: `fix` (builder) → `review` (reviewer); `repair` once → `repair_check` (verifier); ends `passed`, `parked`, `returned`.

The limits on subtasks and money become limits of the run. A hunt that is continued from an earlier folder starts in `scope`, which can lead to `crawl`, `sort`, `rank` or `packages`.

## How we know a default is right

- It passes every check, with the agents and teams of this repo.
- Random walks over every outcome reach each of its ends, and every loop stops.
- A test compares the table below with the folders: a file without a place fails it. Files that are kept word for word are compared with the folder until W7 removes it.
- An agent that reads only the brief of a node knows what to do: a reviewer reads the briefs of one run of each shape.

## Where each file went

| File | Place |
|---|---|
