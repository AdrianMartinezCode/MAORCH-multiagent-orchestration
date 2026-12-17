# 0147. A trusted session is told to relay at once; an answered question is told apart from one that is not yours

- Status: proposed
- Date: 2026-12-17
- Refines: [0146](0146-trusted-relayed-answers.md)

## Context

[0146](0146-trusted-relayed-answers.md) lets the human trust one outside session's relayed answers, but the texts that guide that session were written for an untrusted one: the question notice says "relay their answer with answer_question for them to confirm", and the server instructions say "they confirm it on the page". A trusted session reads that, tells the user to go to the page, and the user does a step that is no longer needed.

A second gap: when `answer_question` meets a question that was already answered (by the human on the page, or by a trusted relay a moment ago), the session read `no pending question <id> of yours`, the same text as for a question that is not its own. It could not tell "someone answered" from "wrong id".

## Decision

- **Two texts, picked per caller.** Only the sentence that tells the session what to do with a question changes; everything else is byte-identical.
  - The notice for a question (`pendingNotices`) ends, for a trusted caller, `(the human trusts this session: ask them here and relay their answer with answer_question <qid>, which reaches the agent at once; they can also answer on the page at /tasks/<task> or with pnpm cli answer <qid>)`. For anyone else it is the 0144 text.
  - The server instructions' last sentence (`noticeInstructions(session, trusted = false)`) says, for a trusted caller, to ask the user here and that the relay "reaches the agent at once, with no Confirm on the page. Never answer for them." The default keeps every existing call and golden unchanged.
- **`trustsAnswers` moves to `core/app/notices.ts`.** The notice is built in core, which may not import a feature's app code. It is the same function, moved unchanged; `relay.ts` imports it from core. `NoticeStore` gains `externals`. Rejected: a new slot on the external part, for one function of two lines.
- **The stdio bridge asks the server.** Claude Desktop reaches the server through `stdio-bridge.ts`, whose instructions were fixed text. At start it connects once to `/mcp/external` with the same token and session header as a call and uses the instructions it gets. If the server is down, refuses the token or takes longer than about two seconds, it uses `noticeInstructions(session)`, the untrusted text, which is also what it used before.
- **"Already answered" says so.** `proposeAnswer` checks in this order, so nothing outside the caller's trees says more than before:
  1. unknown id, no task thread, stale thread, outside the caller's trees, or dismissed with its thread (`answeredBy: cancel`) give `no pending question <id> of yours` (`not_found`), as before;
  2. a question in the caller's trees that is no longer pending gives `question <id> was already answered by <who> at <answeredAt>` (`conflict`), where `<who>` is `the human` or `<caller> (trusted relay)`.
- **A `conflict` code.** `TaskError` gains `conflict`, mapped to 409 in the task and feedback routes' status tables.

## Consequences

- An untrusted session sees exactly today's texts. A trusted one is told to ask the human in the conversation and to relay, with no Confirm.
- A notice reads the trust every time it is built, so a change shows at once. The instructions are read once per connection (and once at the bridge's start), so a trust change shows there only on reconnect. The notice and the relay's own result are the live signal.
- The caller learns that its human or a trusted relay already answered, and by whom, instead of retrying. A question outside its trees reveals nothing new.
- The bridge makes one extra, short request at start, and works as before when the server is down.
- `answer_question`'s tool description, the trust itself (CLI only, per caller id), `confirmProposal`, the scope, stale-task and bad-option checks and `reply_task`'s refusal are unchanged.
