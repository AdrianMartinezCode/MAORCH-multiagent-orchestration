# 0210. The project is called MAORCH

- Status: accepted
- Date: 2027-01-01

## Context

The project had no name of its own, only the description `multi-agent-orchestration`, which [ADR 0075](0075-public-repo-docs-license.md) gave the repository. The human chose a name.

## Decision

- The project is **MAORCH**, in the README, `CLAUDE.md`, the architecture document and the page's browser title.
- The GitHub repository is `MAORCH-multiagent-orchestration`. The npm package name is `maorch`, because npm names must be lowercase.
- Names that say what a part does stay: `agentbus` (the MCP server and the Claude Code plugin), `.agentbus/` in other repos, the `agents-server` service and the `data/` paths. Outside sessions and registered plugins depend on them.
- Links to old pull requests in the plans keep the old repository name; GitHub redirects them.

## Consequences

- Existing clones keep working through GitHub's redirect, but should run `git remote set-url origin`. The redirect ends if a new repository takes the old name.
- The local checkout folder is not renamed: the running service, the worktrees and Claude Code's memory use its path.
