# 0220. An unreadable definition holds its agents

- Status: accepted
- Date: 2027-01-01
- Extends: [0195](0195-broken-teams-saved-tokens-mockups-curl.md)

## Context

A team file that does not load holds the agents it names, but other unreadable files dropped rules without a word: a `teams/` folder or a `rules/` folder that could not be read was taken as missing, and an `agent.md` broken while its agent's turn ran took its `rules:` with it.

## Decision

Only `ENOENT` says that nothing is there.

- A `teams/` folder that cannot be read holds as a team file that names nobody: every agent of that project, core or plugin. A `team.md` or a `rules/` folder that cannot be read fails closed too.
- While the core `teams/` folder cannot be listed, every core agent is denied; you are not.
- An `agents/` folder, core's or a plugin's, that cannot be listed fails the whole rule load, so every decision is denied, yours too.
- An `agent.md` that cannot be read, or whose frontmatter is not a closed YAML mapping, holds that agent, core or plugin.
- An `agents/` folder that cannot be read is reported with the event source errors.

## Consequences

A half-saved `agent.md` denies the tool calls of its running turn until the file is whole. A symlinked agent or team folder is still not read at all.
