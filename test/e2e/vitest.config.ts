import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Browser tests (`pnpm test:e2e`): a headless Chromium drives the built page
// against a sandbox server. Not part of `pnpm test`; needs `pnpm build:web`
// and `pnpm browser:install` once.
export default defineConfig({
  // The paths below are the repo's, not this folder's.
  root: fileURLToPath(new URL("../..", import.meta.url)),
  test: {
    include: ["test/e2e/**/*.e2e.ts"],
    setupFiles: ["test/setup-no-agy.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
