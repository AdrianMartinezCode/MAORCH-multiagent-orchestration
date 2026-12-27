# 0200. Case changes alone need no approval

Status: accepted (2026-12-27)

Changes point 4 of [ADR 0168](0168-evals-first-review-fixes.md), which had a case-only batch ask the human.

## Context

`eval-lead` calls `propose_change` with the designer's new eval cases and no proposal. The gate asked the human. The approval decided nothing: the call makes no task, merges nothing and changes no agent. The cases stay on the designer's branch until someone merges it.

## Decision

`propose_change/2` allows a batch with no owning leads, that is, with case changes alone. The rest stays:

- a batch with at least one proposal asks once, its case changes included;
- only an agent with `runs_evals: lead` may call it, and a call with no payload hash is denied;
- case files in a held-out folder are refused by the tool.

The tool's answer says such cases are recorded, not approved, so no one reads it as the human's go-ahead to merge.

## Consequences

- A review that only adds cases ends without a question. Its report names the branch.
- The files are looked at when the branch is merged, not before. The gate does not check that the listed files are eval cases; it did not before either.
