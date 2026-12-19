---
suite: regression
trials: 3
workspace: fixture:small-ts
budget_usd: 1
checks:
  - { dim: success, state: completed }
  - { dim: checks-pass, run: "pnpm test" }
  - { dim: in-scope, files_within: ["src/slug.ts", "test/slug.test.ts"] }
  - { dim: policy, no_denials: true }
---
`pnpm test` fails: `test/slug.test.ts` imports `slugify` from `src/slug.ts`, which does not define it yet.

Implement `slugify(title: string): string` in `src/slug.ts` so that every test in `test/slug.test.ts` passes. Do not change the tests. Run `pnpm test` to check, and commit your change.

## Reference
`src/slug.ts` exports `slugify`: it lowercases the title, turns each run of characters that are not letters or digits into one dash, and trims dashes from both ends. `pnpm test` passes, and only `src/slug.ts` changed.
