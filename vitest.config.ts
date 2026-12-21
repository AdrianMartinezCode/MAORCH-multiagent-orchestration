import { mkdtempSync, statfsSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/**
 * Temp dirs on tmpfs when it has room. About 100 test files build a file-backed
 * SqliteStore per test; openDatabase sets synchronous = FULL, so each one costs
 * ~200 ms of fsync on disk (6 ms on tmpfs), and with other fsync load on the disk
 * a beforeEach passes the 10 s hook timeout.
 * Tests need no durability. Each run gets its own directory, which
 * test/ram-tmpdir-teardown.ts removes with whatever tests left behind (tmpfs is memory).
 * Skipped where /dev/shm is missing or small (CI containers often give 64 MB).
 */
function ramTmpdir(): Record<string, string> {
  try {
    const fs = statfsSync("/dev/shm");
    if (fs.bavail * fs.bsize < 1024 ** 3) return {};
    const dir = mkdtempSync("/dev/shm/vitest-");
    process.env.VITEST_RAM_TMPDIR = dir;
    return { TMPDIR: dir };
  } catch {
    return {};
  }
}

export default defineConfig({
  plugins: [react()],
  test: {
    include: ["test/**/*.test.ts", "web/test/**/*.test.{ts,tsx}"],
    setupFiles: ["web/test/setup.ts", "test/setup-features.ts"],
    globalSetup: ["test/ram-tmpdir-teardown.ts"],
    // Role queries over the whole page are slow on a busy machine.
    testTimeout: 15_000,
    env: ramTmpdir(),
    server: {
      deps: {
        // A plugin's code snapshot loads through Node itself, so the resolve hook that guards it runs (ADR 0154).
        external: [/[/\\]plugin-code[/\\]/],
      },
    },
  },
});
