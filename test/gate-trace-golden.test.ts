// The tracer's golden runs in parts, one file per part
// (test/gate-trace-golden-<n>.test.ts), so they run in parallel. This guards
// the split: every agent is in exactly one part, and every part has its file.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PARTS, partAgents } from "./gate-trace-golden.ts";
import { specs } from "./rules-golden-cases.ts";

const golden: Record<string, Record<string, string>> = JSON.parse(
  readFileSync(join(import.meta.dirname, "rules-golden.json"), "utf8"),
);

const parts = Array.from({ length: PARTS }, (_, i) => i + 1);

describe("the parts of the tracer's golden", () => {
  it("have every agent in exactly one part", () => {
    const ids = parts.flatMap((n) => partAgents(n).map((s) => s.id));
    expect(ids.sort()).toEqual(specs.map((s) => s.id).sort());
  });

  it("have one file each, which runs its own part", () => {
    const files = readdirSync(import.meta.dirname).filter((f) =>
      /^gate-trace-golden-\d+\.test\.ts$/.test(f),
    );
    expect(files.sort()).toEqual(
      parts.map((n) => `gate-trace-golden-${n}.test.ts`).sort(),
    );
    for (const n of parts) {
      const file = `gate-trace-golden-${n}.test.ts`;
      const source = readFileSync(join(import.meta.dirname, file), "utf8");
      expect(source, file).toContain(`traceGoldenPart(${n})`);
    }
  });
});

describe("the golden file", () => {
  it("has every agent the cases run for", () => {
    for (const s of specs) expect(golden[s.id], s.id).toBeDefined();
  });
});
