# E1: Clean root

Part of [one core, two stacks](README.md) ([ADR 0223](../../decisions/0223-one-core-two-stacks.md)). Can start now, before W7.

From the brief: "the repo's root folder stays clean" (decided 4) and the first step of the proposed order.

## Goal

Only files that a tool or GitHub wants at the root are there. Three files move. New compose files, Dockerfiles and emulator settings will go in `infra/`, which E2 creates.

## What is out

- The definition folders (`agents/`, `teams/`, `config/` and the rest). That is E12.
- `.env` stays at the root: `src/main/cli.ts` loads it from the working directory.
- Old ADRs and plans keep the old names.

## Files

| From | To |
|---|---|
| `vitest.e2e.config.ts` | `test/e2e/vitest.config.ts` (new path) |
| `CONTRIBUTING.md` | `.github/CONTRIBUTING.md` (new folder) |
| `.env.example` | `config/env.example` (new path) |

No port changes.

## Slices

One after the other: both edit `CLAUDE.md` and `README.md`.

**1a. Test config and contributing guide**

- Move the config. Set its `root` to the repo root, so `include: ["test/e2e/**/*.e2e.ts"]` and `setupFiles: ["test/setup-no-agy.ts"]` still resolve.
- `package.json`: the `test:e2e` script names `test/e2e/vitest.config.ts`.
- Move `CONTRIBUTING.md`. Its relative links (to `docs/`, `CLAUDE.md`) gain `../`.
- `README.md` (the line that links to it): point to `.github/CONTRIBUTING.md`.
- `CLAUDE.md`: one line saying that new infrastructure files go in `infra/`.

**1b. Environment example**

- Move the file to `config/env.example`.
- Change the name in the error text of `src/adapters/out/models/catalog-model-gateway.factory.ts:158` and `src/adapters/out/models/missing-key-model.gateway.ts:13`.
- `test/models-pin.test.ts` (lines 92 and 105) pins that text: change the expected name there. Nothing else in the test changes.
- `README.md`, `docs/guides/getting-started.md`, `CLAUDE.md`: the `cp` line and the mention become `cp config/env.example .env`.

`test/worktree-sweep-rules.test.ts` and `test/worktree-sweep-secrets.test.ts` use `.env.example` only as a sample file name. Leave them.

## Tests

- Given the moved config, when `pnpm test:e2e` runs, then it runs the same 12 files as before.
- Given a missing API key, when the model is built, then the error names `config/env.example` (`test/models-pin.test.ts`).
- `test/worktree-sweep-rules.test.ts` and `test/worktree-sweep-secrets.test.ts` stay green.

## Done

- `pnpm check` and `pnpm test:e2e` pass.
- `git grep` finds no `vitest.e2e.config`, no `.env.example` and no link to the root `CONTRIBUTING.md` outside old ADRs, old plans and the two sweep tests.

## Risks

- `scripts/lib/docs-only.ts` counts root `*.md` files and `docs/` as docs. A change to `.github/CONTRIBUTING.md` will now need the full check. This is accepted.
- `config/` is linked into sandboxes (`scripts/lib/sandbox-project.ts`). An example file there does no harm.
- W7 also edits `CLAUDE.md` and `README.md`: whoever merges second rebases those lines.

## Open questions

None.
