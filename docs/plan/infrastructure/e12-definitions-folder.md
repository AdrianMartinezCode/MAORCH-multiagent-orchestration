# E12: Definitions folder

Part of [one core, two stacks](README.md) ([ADR 0223](../../decisions/0223-one-core-two-stacks.md), decision 6). Needs [E1](e1-clean-root.md) and W7, the cutover of the [workflow graphs](../workflow-graphs/w7-cutover.md). Runs alone. No other epic depends on it.

## Goal

`agents/`, `teams/`, `workflows/`, `shared/`, `rules/`, `config/`, `templates/`, `evals/` and `user/` live under one folder. The agents behave as before.

The name is a proposal: `agentbus/`, the same layout as a plugin's `.agentbus/`. The alternative is `definitions/`. Nothing found in the code prevents either move.

## What is out

- Plugins: their inner layout does not change.
- `data/`, which stays at the repo root.
- Any change to a rule, an agent or a team beyond its paths.

## First, two roots

Today `src/core/plugin/domain/model/plugin-root.ts:37-40` sets the definitions root, the repo root and the server root to the folder that holds `--agents`. They become:

- `definitionsDir`: the folder that holds `agents/`.
- `repoDir` and `serverRoot`: the parent of `definitionsDir` when its name is the new folder, else the same folder. `data/` stays under `serverRoot`.

The joins of `rules`, `config`, `user` and `agents` to `serverRoot` use the definitions root instead: `src/main/deps.ts:100`, `cli-task-deps.ts:54`, `stack-services.ts:71`, `stack-core.ts:94`, `features.ts:140`, and `src/adapters/out/definitions/fs-agent-folder.reader.ts:193`.

An agent's `workspace: .` resolves against `repoDir` (`fs-agent-folder.reader.ts:206-210`), and a task's workspace in `resolve-task-workspace.use-case.ts:29`. With `repoDir` as the repo root, no `agent.md` changes.

## What names each folder

| Folder | Where (besides the joins above) |
|---|---|
| All | Default `--agents` (`src/adapters/in/cli/arguments.ts:16`, `usage.ts:54`), `scripts/lib/sandbox-project.ts:20-30,66-68`, many tests, `docs/guides/`, `CLAUDE.md`, `.claude/skills/add-agent/`, agents' texts (`agents/ops/agent.md:47,49,58`) |
| `agents/` | `tsconfig.json:18`, `.gitignore:9,13`, `self-update.ts:27`, every `agents/*/agent.ts` (one more `../` to reach `src/`), `prolog-rule.reader.ts:39,43`, `rules.ts:224,477`, `case-changes.ts:32`, `cases-at.ts:112`, `scripts/sandbox-tasks.ts:66` |
| `teams/` | `src/core/agent/domain/model/team.ts:112`, and the same anchored regexes as `agents/` |
| `shared/` | `tsconfig.json:18`, `skill.ts:12`, `skills.ts:54`, `spec-cache.ts:80`, `shared/repo-tools.ts:3`, `sandbox-tasks.ts:68` |
| `workflows/` | W7 removes the built-in folders, so likely nothing is left. The folders of `agents/*/workflows/` go with `agents/` |
| `rules/` | `fs-plugin-source.reader.ts:208` (`CODE_ROOT`), `rules.ts:257`, `prolog-rule.reader.ts:40,45,47`, `scripts/inventory-record.ts`, `test/rules-inventory.test.ts`, the goldens |
| `config/` | `stack-core.ts:94`, `models.ts:9`, `src/main/model.module.ts:24` (relative to the working directory), `usage.ts:66`, `sandbox-tasks.ts:64`, the untracked `config/events.json`, and the name `config/env.example` that E1 writes |
| `templates/` | `fs-plugin-source.reader.ts:207` |
| `evals/` | `profiles.ts:19`, `rubrics.ts:16`, `eval-runs.module.ts:137`, `case-changes.ts:32`, `cases-at.ts:114`. `data/evals` stays |
| `user/` | `src/core/agent/domain/model/prompt-files.ts:11`, `spec-cache.ts:81`, `.gitignore:11`, and the untracked `user/USER.md` |

Line numbers were read at `a8338397`. **Search again after W7:** it changes the plugin loader, the agents' texts and `features.ts`.

**Plugins stay as they are.** Their roots are built apart (`src/features/plugins/domain/model/plugin.ts:61-62`, `fs-plugin-source.reader.ts:216-217`). Their inner layout must not change (`plugins.ts:46-64`, `plugin-code.ts:79-96`, `skill.ts:12`, the evals' `cases.ts:41-47`). A plugin agent's `USER.md` needs the definitions root of the core.

## Slices

One after the other, with nothing else open: the move touches files and tests all over the repo. Recommended window: after W7 and before [E3](e3-turn-steps.md) starts. If E3 has started, wait for the end of an epic. E6 shares `arguments.ts`, `src/features/evals/` and `CLAUDE.md` with it.

| | What | Files |
|---|---|---|
| 12a | The two roots, no move: nothing changes for today's layout | `plugin-root.ts` and the joins above, their tests |
| 12b | A test of the gate with a missing rules folder, and a fix if it lets more through | A new test, `src/adapters/out/swipl/rules.ts` if needed |
| 12c | The move with every path that names a folder, in one merge | The folders and the table above |
| 12d | Guides, `CLAUDE.md`, README, and the steps to update a server | `docs/`, `CLAUDE.md`, `README.md` |

`pnpm move-files` helps with code files, but it follows only exact file paths: check the rest by search.

## The server that is running

- The self-update (`self-update.ts:44-104`) moves the files while the old process still points at the old folders, and restarts only when running turns and eval runs have ended. Until then specs reload from missing folders (`spec-cache.ts:76-81`) and rules are consulted again (`rules.ts:238-257`).
- **Not checked:** if `ruleNames` returns `[]` for a missing folder, the gate empties its rules. Slice 12b tests it. Without that proof, update with the server stopped.
- The restart reuses the arguments (`self-update.ts:174-186`), so a server started with `--agents agents` breaks.
- A pull does not move untracked files: `user/USER.md`, `config/events.json`, old memory notes, `knowledge/papers/pdf/`. Move them by hand.
- Open task worktrees keep the old layout and will conflict: finish or merge them first.
- Stored repo paths (rule hashes, case files of proposals, old eval refs) keep the old form.

## Eval cases that land by themselves

An approved case change lands through `proposal.tools.ts:152`, `case-changes.ts:32` and `landing-task.ts:30-68`.

- Land or drop the pending case branches before the move.
- Change the pattern at `case-changes.ts:32` and its message at `:56`, or the new paths are refused.
- Change `cases-at.ts:112`, or validation is skipped without an error.
- `cases-at.ts:64` finds no cases at a ref from before the move: decide what a comparison with such a ref says.
- `eval-git.ts:112` should mark a run as dirty for changes in the definitions, as today.

## Tests

- With `--agents x/agentbus/agents`, the definitions root is `x/agentbus` and the repo root is `x`. With `--agents x/agents`, both are `x`.
- A test fails if one of the old folders exists at the repo root.
- A case change under the new paths lands, and an invalid one is refused.
- A missing rules folder never allows a call that the rules deny.

## Done

- The nine folders are gone from the root, and `pnpm check` and `pnpm test:e2e` pass.
- The rules golden and the gate's cases give the same decisions.
- A sandbox run shows the agents, the teams, the shared skills and `USER.md` in the prompt.
- A plugin loads as before.

## Risks

- A path that fails without an error: a skipped validation, an empty rules list, a missing `USER.md`.
- Other people's clones and open branches must follow the move.
- The image of [E2](e2-containers-baseline.md) may copy these folders: check `infra/`.

## Open questions

- The name: `agentbus/` or `definitions/`.
- Whether the server refuses to start when the old `--agents agents` is given, with a message that names the new path.
