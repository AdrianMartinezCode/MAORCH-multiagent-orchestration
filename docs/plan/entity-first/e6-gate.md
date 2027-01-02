# E6: `gate`

Same method as [E2](e2-task.md) to [E5](e5-message-schedule-subscription.md). No behaviour change. The code standards decide; this file only says what goes where.

## The decisions that shape it

- **The gate answers; it does not act.** `Gate`, a function type, becomes the out port `ActionPolicy` with one method, `decide`. The rules stay in Prolog, behind it.
- **`authorize-action` no longer runs the tool-call chain.** For a caller outside a turn it is three steps: ask the policy, write the audit entry, throw `ActionDeniedError` unless allowed. The chain is for the tools of a turn and belongs to the engine (E7). A feature's step may only act on a turn's call; the one there is, the review of a note, already ignores the others.
- **The types of a trace are the gate's, not the page's.** The Prolog adapter makes them, two entry points show them. They move from `contract/gate.ts` to `core/gate/domain/model/`; the contract exports them under the same names, so the page does not change.
- **Explaining is not deciding.** `GateExplainer` does two things: it evaluates an action that nobody asked for, and it lists rules. Two out ports: `ExplainedActionPolicy` and `RuleReader`.
- **The routes stop deciding what an answer means.** Comparing the files of two rule versions, and "no trace was kept, and this is the recording mode", are use cases.
- **`accepts_tasks_from` stays in two places, and a test ties them.** The gate must decide it in Prolog, the list must show it without the engine. One test runs both over the same table of callers. They differ for an eval run (`evals:*`), which the gate lets through on purpose and which never lists agents: the test says so.

## `core/gate`

| New | From |
| --- | --- |
| `domain/model/action.ts`: `Action`, `FeatureAction` | `domain/action.ts` |
| `domain/model/gate-input.ts`: `GateInput`, `TaskFacts`, `ThreadContext` | `ports/gate.ts` |
| `domain/model/gate-result.ts`: `GateResult`, `GateDecision`, `StepDecision`, `GateDetail`, `GateLayer`, `layerOf`, `describeDecision`, `ruleName`, `loosenedRule` | `domain/gate.ts` |
| `domain/model/fact.ts`: `Fact`, `PlValue` | `domain/gate.ts` |
| `domain/model/trace-settings.ts`: `TraceSettings`, `Mode`, `modeFor`, `shouldTrace` | `domain/gate-traces.ts` |
| `domain/model/rule-assignments.ts` | `domain/rule-assignments.ts` |
| `domain/model/gate-trace.ts`, `rule-entity.ts`, `explanation.ts` | `contract/gate.ts` |
| `domain/model/decision-record.ts`: `DecisionRecord`, `DecisionFilter` | `store/gate.ts` (`GateDecisionRow`, `GateDecisionFilter`) |
| `domain/model/audit-entry.ts` | `store/audit.ts` |
| `domain/errors/`: `ActionInputError`, `UnknownGateAgentError`, `MatrixTooLargeError`, `InvalidTraceSettingsError`, `DecisionNotFoundError`, `DecisionWithoutActionError` | `swipl/gate-explain.ts`, plain errors, route texts |
| `ports/out/action.policy.ts`: `ActionPolicy` | `Gate` |
| `ports/out/explained-action.policy.ts`, `ports/out/rule.reader.ts` | `GateExplainer` |
| `ports/out/reach.reader.ts`: `messages()`, `tasks()` | `Reaches`, twice |
| `ports/out/audit.log.ts` | `store/audit.ts` |
| `ports/out/decision.reader.ts`: `list`, `find`, `rulesFiles`, `changedBy` | `GateQueries` |
| `ports/out/agent-rule.reader.ts`: `facts(spec)`, `files()`; needs no engine | `agentFacts` and `ruleNames`, read by `find-agent.route.ts` |
| `ports/out/gate-trace.repository.ts`, `trace-settings.repository.ts` | `GateTraces`, `GateTraceSettings` |

`RulesLoadError` is not a refusal: the server's own files are wrong. Like `AgentConfigError` it stays a plain `Error`, in `domain/errors/`, and the routes of the gate keep their 503 for it in the error mapper.

**Use cases.** `commands/authorize-action`, `commands/change-trace-settings` (`settings`: throws for an unknown agent or mode; keeps the old one). `queries/list-decisions`, `find-decision`, `read-decision-trace` (the trace, or the recording mode), `reevaluate-decision`, `explain-action`, `compare-actions` (the matrix), `list-rules`, `find-rule-entity`, `find-affected-agents` (with the changes of the last seven days), `get-trace-settings` (with what the store holds), `list-reachable-agents`.

A server without the engine (tests, some commands) has no explainer: those routes answer 503 as today. The module leaves these use cases out; the routes check once.

## Adapters

- `adapters/out/swipl/`: `PrologActionPolicy`, `PrologExplainedActionPolicy`, `PrologRuleReader`, `PrologReachReader`, over the same `PrologRules` and spec loader. `actionKey`, facts and the tracer stay. Deciding stays synchronous from the assert of the facts to the answer.
- `adapters/out/sqlite/`: `SqliteDecisionReader`, `SqliteGateTraceRepository`, `SqliteTraceSettingsRepository`. `features/evals` builds the reader itself today: it gets the port.
- `adapters/in/http/gate/`: one file per route of `/api/gate/*` and `/api/settings/gate-traces`; bodies and queries checked by zod, with today's texts and statuses. `adapters/in/cli/gate/`: `gate explain`, `gate trace`.
- `POST /gate` and `/gate/antigravity` decide a turn's tool call: they stay where they are until E7.
- `find-agent.route.ts` imports facts and rule names from the Prolog adapter. It asks `queries/get-agent-rules` over `AgentRuleReader` instead, which works without the engine, as today.

## Slices

| # | Slice | After |
| --- | --- | --- |
| 0 | Moves and renames, `gate(input)` to `policy.decide(input)`, and the ports, request types and errors that slices 1 and 2 share, by script (orchestrator) | E5 |
| 1 | `authorize-action` without the chain; the four adapters of `swipl`; `reach.reader`; the `accepts_tasks_from` test | 0 |
| 2 | The queries and `change-trace-settings` over the readers and repositories of SQLite | 0 |
| 3 | Entry points: the routes of the gate, its two commands, the agent routes; `contract/gate.ts` only exports | 1, 2 |

1 and 2 run in parallel.

## What a reviewer compares by hand

- Every decision of an outside caller leaves exactly one audit row, also a refused one and also when the rules do not load. A refused action has no effect.
- `rules_error` still denies. A tracer error never changes a decision.
- No `await` between the assert of the facts and the answer, in the policy, the explainer and the readers.
- The error bodies of `/api/gate/*`: `body`, `syntax` with its column, `action`, `too_large`, `unknown_agent`, `rules_error`, `not_recorded` with the mode, `no_action`, `settings`.
- An invalid trace setting keeps the old one.
- `rules-golden`, `test/chain` and every `*-gate` test pass with no changed assertion.
