import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { usage } from "../src/adapters/in/cli/usage.ts";
import { adapterRegistry } from "../src/features/adapter-registry.ts";
import { main } from "../src/main/cli-main.ts";

async function cli(...args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(args, {
    out: (l) => out.push(l),
    err: (l) => err.push(l),
  });
  return { code, out, err };
}

describe("cli usage errors", () => {
  it.each(["wait-notices", "mcp-stdio"])(
    "%s with a bad --port prints the error and usage, exit 2",
    async (command) => {
      const r = await cli(command, "me", "--port", "abc");
      expect(r.code).toBe(2);
      expect(r.err.join("\n")).toContain("error: --port must be 1-65535");
      expect(r.err.join("\n")).toContain(usage());
    },
  );

  it.each([
    [["grant"], "external grant needs <name>"],
    [
      ["frobnicate", "x"],
      "unknown external action 'frobnicate' (add, list, remove, grant, revoke, trust-answers, untrust-answers, hook)",
    ],
  ])(
    "external %j prints the error and usage, exit 2",
    async (args, message) => {
      const root = mkdtempSync(join(tmpdir(), "cli-usage-"));
      try {
        const r = await cli(
          "external",
          ...args,
          "--db",
          join(root, "agents.db"),
          "--agents",
          join(root, "agents"),
        );
        expect(r.err.join("\n")).toBe(`error: ${message}\n\n${usage()}`);
        expect(r.code).toBe(2);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    },
  );

  it("a feature command with --help prints its own usage, exit 0", async () => {
    const approve = adapterRegistry.cli.get("approve");
    expect(approve).toBeDefined();
    const r = await cli("approve", "--help");
    expect(r.code).toBe(0);
    const text = r.out.join("\n");
    expect(text).toContain(approve?.usage.trim());
    expect(text).not.toContain("commands:");
  });

  it("--help without a command still prints the global usage", async () => {
    const r = await cli("--help");
    expect(r.code).toBe(0);
    expect(r.out.join("\n")).toBe(usage());
  });
});
