# Close the gaps of the worktree sweep before it is switched on

Follow-up of task `t_cafbf7ac` (ADR 0203, `docs/plan/worktree-sweep/spec.md`), merged in PR 271. The human asked for these gaps to be fixed before `--sweep-worktrees` is turned on.

**Start from `origin/main` at `48e9b3d3` or later.** The server's main checkout is behind, so a new worktree may start from a commit without the sweep: check that `src/adapters/git/sweep-plan.ts` exists, and fast-forward to `origin/main` first.

**No spec approval needed**: the human approved closing these gaps and the behaviour is set below. Go straight to build and one review. Ask me only if something here cannot be done safely or would weaken a guarantee of ADR 0203.

## Fixes (tests first)
1. **Bug reproductions must not go public.** On a repo that GitHub does not confirm as private, commits made by a bug hunt (the item's task tree was started for `bughunt-lead` / `team:bughunt`) are never pushed or given a PR by the sweep: keep them, with a reason that says so. On a private repo they get a PR as usual. Use the task tree, not the commit message. Also correct `docs/guides/teams.md` and `teams/bughunt/team.md` if their "pushes nothing" is not exact after this.
   In the last dry run, two planned PRs were "test: reproduce bug reports A5 to A8" and "Reproduce bug reports C4 to C8 and format the reproductions". Check from the stored tasks which tree they came from. If it is not a bug hunt tree, this rule misses them: find one from recorded data that covers them, or tell me.
2. **Secret scan gaps** (`src/core/domain/worktree-sweep.ts`, `SECRETS`). Add Stripe-style keys (`sk_live_`, `rk_live_`, and `whsec_` webhook secrets) and look for other common formats it misses. Build test values by concatenation so that no secret-looking string is in the repo.
3. **False alarms.** In the last dry run 2 commits were kept for "a password in a URL" (they change only gate rules, a guide and rule tests) and 7 for another repo's folder name, at least one being an ordinary word used in this repo's own `package.json`. Read the matched lines and narrow the rules only as far as is safe. For names, a word already present in the target repo's default branch reveals nothing new, so that is one safe test. For URLs, reserved example hosts are one. When unsure, keep blocking. Do not write any other repo's name in code, tests, docs, commits or your result.
4. **PR slots** (`sweep-plan.ts:529` in the review): an `open-pr` item with an unsafe name must be decided as kept in the plan, before slots are counted, so it never takes one of the 5. The same goes for any item whose PR creation keeps failing: it must not block the ones behind it for ever.
5. **Missing test**: a push test and an `open-pr` test where the thread holds another known repo's name, expecting no push and no PR. They must fail if the `scanPublished` calls are removed.
6. **Leftovers that never clear**
   - Entries below pure tool caches that ignore themselves (`.pytest_cache`, `.ruff_cache`, `.mypy_cache`, `__pycache__`) count as rebuildable. Not below `build`, `dist` or `coverage`: a `build/.env` must still keep the folder.
   - Ignored `data/`: I looked, and in this repo's worktrees it is mostly `data/browser/*.png`, the screenshots of e2e runs. Let `data/browser/` stop blocking removal. Prefer moving it aside as `runs/` is, unless the size makes that unreasonable; then propose another way. Anything else under `data/` still keeps the folder.
   - Local branches `agent/<something>` that lack the `<agent>@<thread>` form (for example `agent/builder-reaction-goldens-fix`) were made by agents but count as the human's, which leaves other items waiting for ever. Treat them as agentbus's, with the same guarantees and holds, except a static agent's own reused branch `agent/<agent>`, plugin agents included. If a branch's origin is uncertain, keep it.
   - An item that waits on a kept commit stays kept. Do not weaken that; the fixes above should free most of them.
7. **`git worktree remove` killed after 60 s** can leave a large folder half removed. Give removal a longer limit, and make a half-removed folder recoverable or clearly reported.

## Limits
- No sweep, push, PR or deletion on real repos or the live database; the read-only dry run is fine. Push nothing; I ship it.
- **Do not run the full `pnpm check` or `pnpm test:e2e`**: the full check takes about 28 minutes and exceeds your 15-minute turn, which is what failed `t_63e367a3`. Run the sweep, CLI and layer tests, typecheck and lint. I run the rest.
- Update ADR 0203's follow-up with a new ADR if a decision changes (check `origin/main` for the next free number), plus the matching guide.

## Return
The branch and head, the checks run, and a fresh dry run of this repo: totals by outcome and reason next to the previous ones (1111 items: 867 remove, 197 keep, 42 wait, 5 PRs), the PRs a first sweep would open, and what would still stay for good and why.
