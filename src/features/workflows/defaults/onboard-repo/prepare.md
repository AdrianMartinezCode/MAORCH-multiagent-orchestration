Set up a project plugin for the target repo. The task: {{request}}

Read `CLAUDE.md`, `AGENTS.md` and the README's first screen yourself, and call `plugin_format`, `mcp__agentbus__list_agents` and `mcp__agentbus__list_plugins` for the format and the core roster. Field names, limits, rule names and the layout of a plugin come live from `plugin_format`; never copy them from memory.

Then decide which parts of the repo are big or unfamiliar enough for a scout, at most 4, each with one code-map question (a folder, a layer, the build and test layout, the CI files). Send none for a small repo you can read yourself. No scout runs a command: every command is declared and unverified until a new agent runs it. Aim to spend little here: the profiling budget is about $5 for the maps and the profile together.

Return `questions`, one text per scout question (an empty list for none), and `roster`, the core agents and what each does.
