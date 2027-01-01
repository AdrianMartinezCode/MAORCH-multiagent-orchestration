import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { main } from "../src/main/cli-main.ts";

let root: string;
let agents: string;
let mem: string;

const legacy = (id: string) => join(agents, id, "memory", "MEMORY.md");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "cli-memory-import-failure-"));
  agents = join(root, "agents");
  mem = join(root, "mem");
  for (const id of ["builder", "writer"]) {
    mkdirSync(join(agents, id, "memory"), { recursive: true });
    writeFileSync(
      join(agents, id, "agent.md"),
      `---\nmodel: default\ncan_message: []\n---\nYou are ${id}.\n`,
    );
    writeFileSync(legacy(id), "- Z\n");
  }
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

async function cli(...args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(
    [...args, "--db", join(root, "agents.db"), "--agents", agents].concat(
      "--memory",
      mem,
    ),
    { out: (l) => out.push(l), err: (l) => err.push(l) },
  );
  return { code, out, err };
}

describe("memory import that fails part way", () => {
  it("keeps the first agent's line and the failing agent's MEMORY.md", async () => {
    // A file where the second agent's memory folder belongs fails its write.
    mkdirSync(mem);
    writeFileSync(join(mem, "writer"), "");
    const r = await cli("memory", "import");
    expect(r.code).not.toBe(0);
    expect(r.out).toEqual([`builder: role: 1; deleted ${legacy("builder")}`]);
    expect(existsSync(legacy("builder"))).toBe(false);
    expect(readFileSync(legacy("writer"), "utf8")).toBe("- Z\n");
  });
});
