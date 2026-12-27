import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    include: ["test/**/*.test.ts", "web/test/**/*.test.{ts,tsx}"],
    setupFiles: [
      "test/setup-no-agy.ts",
      "web/test/setup.ts",
      "test/setup-features.ts",
      "test/setup-eval-reads.ts",
    ],
    // Load alone must not turn a run red: unattended landings fail for good on a red check.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    server: {
      deps: {
        // A plugin's code snapshot loads through Node itself, so the resolve hook that guards it runs (ADR 0154).
        external: [/[/\\]plugin-code[/\\]/],
      },
    },
  },
});
