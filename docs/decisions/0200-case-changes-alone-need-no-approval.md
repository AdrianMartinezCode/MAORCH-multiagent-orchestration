# 0200. Case changes alone need no approval

Status: accepted (2026-12-27), amended by [0201](0201-approved-eval-cases-land-by-themselves.md): the cases also land on `main` by themselves, and a tainted thread asks

Changes point 4 of [ADR 0168](0168-evals-first-review-fixes.md), which had a case-only batch ask the human.

## Context

`eval-lead` calls `propose_change` with the designer's new eval cases and no proposal. The gate asked the human. The approval decided nothing then: the call made no task, merged nothing and changed no agent. The cases stayed on the designer's branch until someone merged it.

## Decision

`propose_change/2` allows a batch with no owning leads, that is, with case changes alone. The rest stays:

- a batch with at least one proposal asks once, its case changes included;
- only an agent with `runs_evals: lead` may call it, and a call with no payload hash is denied;
- case files in a held-out folder are refused by the tool.

**Amended by [0201](0201-approved-eval-cases-land-by-themselves.md).** By the human's standing decision of 2026-12-27, such a batch needs no approval and still lands on `main`: the call makes a task for `ops` that merges the pinned commit, and the tool's answer names that task. The server checks the listed files before the gate, and nobody looks at the branch at a later merge. In a tainted thread the call asks, case changes alone included.

## Consequences

- A review that only adds cases ends without a question, except in a tainted thread.
- The gate itself does not check that the listed files are eval cases; the tool does, before the gate (ADR 0201).
