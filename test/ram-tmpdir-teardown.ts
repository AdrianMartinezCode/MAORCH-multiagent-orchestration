import { rmSync } from "node:fs";

/** Removes the run's tmpfs temp dir (see vitest.config.ts), with whatever tests left in it. */
export default function setup(): () => void {
  return () => {
    const dir = process.env.VITEST_RAM_TMPDIR;
    if (dir) rmSync(dir, { recursive: true, force: true });
  };
}
