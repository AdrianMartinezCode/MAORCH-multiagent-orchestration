# 0176. The eval judge runs on Claude Sonnet

- Status: accepted
- Date: 2026-12-24
- Amends: [0162](0162-evals.md) §5

## Context

ADR 0162 §5 made `eval-judge` a native agent on a non-Anthropic model chain (`groq-oss`), so that the judge was a different family from the Claude agents it grades.

## Decision

The human decided to move the judge to Claude Sonnet: `eval-judge` is a `claude-sdk` agent on `model: sonnet`. The rest of §5 stands: it answers in text with no tool and no feature context, and its input is the packed item.

Because a judge task is capped at $0.05, a toolless agent (`isToolless`) runs with a small prompt in the SDK runner: its system prompt is the agent's own text and not the `claude_code` preset, and it is offered no built-in tools and no MCP servers. Other agents' options do not change.

## Consequences

- Risk: the judge is now the same family as the agents it grades, so it may share their blind spots or favour their style, and the different-family guard of §5 is gone. The check is calibration: a rubric's judge is trusted only when it agrees with human labels (ADR 0162), per rubric version and per judge model. A model change marks the rubric uncalibrated again, so the existing verdicts and labels of `groq-oss` do not carry over to `sonnet`.
- Cost per judged item is higher than on `groq-oss`; the $0.05 cap per task stays.
- `config/models.json` is not changed: it still names `groq-oss` for the native agents that use it.
