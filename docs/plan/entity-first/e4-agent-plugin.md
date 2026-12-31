# E4: the `agent` and `plugin` entities, and the end of `Definitions`

Same method as [E2](e2-task.md) and [E3](e3-approval-question.md). No behaviour change. The code standards decide; this file only says what goes where.

## The decisions that shape it

- **`Definitions` splits by entity.** One port reads agents, teams, plugins and workflows, so everything that needs one of them receives all four. It becomes four read-only repositories, and nobody outside `core/agent` and `core/plugin` asks them directly: other entities, features and entry points use queries.
- **A folder path is data, not a port.** `definitions.root` and `definitions.agentsDir` never change while the server runs. Whoever needs them gets the value (`projectRoot: PluginRoot`, `agentsDir: string`) in its constructor or deps.
- **A broken file is not a refusal.** `AgentConfigError` says that a file on disk is wrong, whoever asked. As a `DomainError` it would turn a 500 into a 400. So it stays a plain `Error` with its name and texts, and lives in `core/shared/agent-config.error.ts`, since agents, teams, plugins, workflows, evals and the gate's rules all throw it.
- **`Agent` is a reader, not an entity.** `load()` and `loadWithCode()` read files. The interface becomes the out port `AgentFolderReader`; the entity is what it returns, `AgentSpec`.

## `core/agent`

| New | From |
| --- | --- |
| `domain/model/agent-id.ts`: `AgentId`, `TeamId`, `TeamRole` | `domain/message.ts` |
| `domain/model/agent-spec.ts` | `domain/agent-spec.ts` |
| `domain/model/agent-folder.ts`: `AgentFolder` (`id`, `dir`, `memoryRoot`), what a feature's `agentView` receives | part of `Agent` |
| `domain/model/agent-listing.ts`: `AgentListing`, an `AgentFolder` with `plugin?` and either `spec` or `error` | what `/api/agents` builds by hand |
| `domain/model/{agent-config,agent-fields,field-spec,runner-kind}.ts` | `domain/agent-config/*`, `app/agent-config.ts` |
| `domain/model/{agent-code,skill,prompt-files,capability}.ts` | `domain/{agent-code,skills,prompt-files}.ts`, `ports/capabilities.ts` |
| `domain/model/{team,team-address,team-entry,team-context}.ts` | `domain/{team,address}.ts`, `app/queries/team-list.ts`, `app/team-context.ts` |
| `ports/out/agent.repository.ts`: `has(id)`, `find(id)`, `all(workspace?)`, `folders()` | `Definitions`, `loadAgents` + `pluginAgents` |
| `ports/out/agent-folder.reader.ts` | `domain/agent.ts` |
| `ports/out/team.repository.ts`: `dir`, `all()` | `Definitions` |
| `ports/out/capability.gateway.ts`: `CapabilityGateway`, `CapabilitySession` | `ports/capabilities.ts` (`CapabilityHost`) |

- `parseAgentConfig` imports the feature registry today. It gets the features' fields as an argument, so it is a rule of the domain; the adapter passes `registry.fields`.
- `has` is true for an agent whose file is broken, `find` is null for it. Both stay.

Queries, beside `list-agents` and `resolve-task-target`:

| Query | Answers | Replaces |
| --- | --- | --- |
| `find-agent` (`id`) | `AgentSpec`, or null | `definitions.spec` |
| `check-agent-exists` (`id`) | boolean | `definitions.hasAgent` |
| `list-agent-specs` (`workspace?`) | every spec that loads | `definitions.specs` |
| `list-agent-listings`, `find-agent-listing` (`id`) | `AgentListing` | `loadAgents` + `pluginAgents` in routes, the CLI and `memory` |
| `load-teams` | `TeamLoad` | `definitions.teams` |
| `list-teams` (`agents`, `scoped`) | `TeamEntry[]` | `listTeams` |
| `resolve-address` (`address`) | `Target`; throws `UnknownTeamError` | `teamsFor` + `resolveTarget` |

`resolve-address` loads the teams only for an address that starts with `team:`, as `teamsFor` does. Rewriting an action's address stays a pure function next to it; `core/shared/teams-for.ts` goes.

## `core/plugin`

- `domain/model/{plugin-manifest,plugin-id,plugin-root,plugin-code,plugin-imports}.ts`, from `domain/plugin-*`.
- `ports/out/plugin.repository.ts`: `all()`: `PluginLoad`. `queries/list-plugins`.
- `app/plugins-env.ts` belongs to the `plugins` feature and moves with it (E8).

## `core/workflow`

Only `ports/out/workflow.repository.ts`, with the five workflow methods of `Definitions`. Its domain and queries come in E8. Until then the workflow feature, `plans` and the page's routes take `Pick<WorkflowRepository, …>`.

## Adapters and wiring

- `adapters/out/definitions/`: `fs-agent.repository.ts`, `fs-team.repository.ts`, `fs-plugin.repository.ts`, `fs-workflow.repository.ts`, `fs-agent-folder.reader.ts` (`FsAgent`). Which folder and plugin an id or a workflow belongs to is asked by three of them: one file, `definition-folders.ts`.
- `adapters/in/{http,mcp,cli}/agent/`: `/api/agents`, `/api/agents/:id` and its steps, `/api/teams`, `list_agents`, `teams`. They no longer import `adapters/out/definitions`.
- `main/agent.module.ts`, `main/plugin.module.ts`.
- `AgentDetailsQueries` (`store/agent-activity`) is made of turns, sessions and messages: it moves with `turn` (E7).

## Slices

| # | Slice | After |
| --- | --- | --- |
| 0 | Moves and renames, by script (orchestrator) | E3 |
| 1 | `parseAgentConfig` without the registry; the four repositories and the folder reader, contract tests over a fixture folder and the fakes. `fsDefinitions` stays, built from them | 0 |
| 2 | The queries, both modules and the test support; `core/agent` and `core/task` use them; `FeatureDeps`, the HTTP deps and the turn's context offer them beside `definitions` | 1 |
| 2b | `core/app`, `core/engine`, `adapters/out/{claude,git}` | 2 |
| 3 | Entry points | 2 |
| 4 | Features: `plans`, `memory`, `feedback`, `workflows`, `plugins`, `evals` | 2 |
| 5 | `Definitions`, `fsDefinitions` and `teams-for.ts` gone (orchestrator) | 2b, 3, 4 |

2b, 3 and 4 do not share files: 3 owns `src/adapters/in`, 4 owns `src/features`.

## What a reviewer compares by hand

- Files are read on every call: an edit to `agent.md` or `team.md`, or a plugin added to the registry, applies on the next turn. Nothing caches more than `spec-cache.ts` does today.
- How often files are read: `/api/agents/:id` loads one agent, not all; sending to a plain agent id reads no team.
- One broken `agent.md`, `team.md` or `plugin.md` hides nothing else, and its text reaches the page, the CLI and the error for `team:<id>` as before.
- The memory folder an agent is loaded with: the routes pass the server's, `definitions.spec` the default. A difference that shows is a finding, not a fix.
- A plugin's agents: `<plugin>.<name>`, short names, the workspace filter with symlinks followed, untrusted code not loaded.
- The gate's facts do not change: `rules-golden` and `agents-folder` pass untouched.
