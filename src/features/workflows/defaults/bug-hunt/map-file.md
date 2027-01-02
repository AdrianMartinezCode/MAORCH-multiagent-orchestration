`map.md` in the hunt's folder holds:
- the areas: name, paths, has a UI or not;
- the rig: install and test commands, how long each took, whether the test command ran to the end, how the UI starts (a URL, `npm run dev` or `npm start`, or "not opened");
- the tests that already fail at the base commit, or none;
- the documents that record accepted decisions;
- the logs that may be read, or none;
- the commands each agent may run, from the table below, kept to the ones this repo has.

Nothing outside an agent's row runs, so ask no agent for the output of another command.

- **Tests** (`verifier`, `bug-crawler`, `debugger`, `builder`, `reviewer`): `pnpm test`, `pnpm vitest`, `npm test`, `pytest`, `python -m pytest`, `uv run pytest`, `go test`, `cargo test`, `make test`.
- **Install** (those five and `ux-evaluator`): `pnpm install --frozen-lockfile`, `npm ci`.

| Agent | Also |
|---|---|
| `verifier`, `bug-crawler`, `reviewer` | `pnpm check`, `pnpm check:docs`, `pnpm lint`, `npm run lint` |
| `debugger` | `pnpm check`, `pnpm check:docs`, `pnpm exec tsc`, `go build` |
| `builder` | `pnpm check`, `pnpm check:docs`, `pnpm lint`, `npm run lint`, `pnpm typecheck`, `npm run build`, `go build`, `go vet`, `cargo build`, `cargo check`, `pip install`, `.venv/bin/pip install` |
| `ux-evaluator` (no tests) | `pnpm build:web`, `npm run build` |
| `scout` (reads only) | `git log`, `git show`, `git grep`, `git ls-files` |
