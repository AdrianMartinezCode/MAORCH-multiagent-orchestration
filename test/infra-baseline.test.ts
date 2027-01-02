import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
} from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { main } from "../scripts/infra-baseline.ts";
import { percentile, summarize } from "../scripts/lib/baseline-stats.ts";
import { openDatabase } from "../src/adapters/out/sqlite/schema.ts";

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "ib-test-"));
  dirs.push(dir);
  return dir;
}

interface Turn {
  id: string;
  agent?: string;
  /** Audit rows as "action", or "action!" for a denied one. */
  audit?: string[];
  args?: string;
  steps?: string[];
  text?: string;
  /** How often the message was tried. */
  attempts?: number;
}

/** A database with the real schema. Audit rows of `orphans` have no turns row. */
function database(turns: Turn[], orphans: string[] = []): string {
  const path = join(tempDir(), "bus.db");
  const db = openDatabase(path);
  const at = "2027-01-01T00:00:00.000Z";
  const message = db.prepare(
    "INSERT INTO messages (id, thread, from_agent, to_agent, kind, body, hops, status, attempts, created_at, updated_at) VALUES (?, ?, 'human', ?, 'request', ?, 0, 'done', ?, ?, ?)",
  );
  const turn = db.prepare(
    "INSERT INTO turns (message_id, agent, output_text, tool_calls_json, created_at) VALUES (?, ?, ?, '[]', ?)",
  );
  const audit = db.prepare(
    "INSERT INTO audit (agent, action, args_json, decision, rule, message_id, created_at) VALUES (?, ?, ?, ?, 'r', ?, ?)",
  );
  const step = db.prepare(
    "INSERT INTO turn_steps (message_id, seq, kind, data_json) VALUES (?, ?, 'tool', ?)",
  );
  const addAudit = (id: string, agent: string, row: string, args: string) => {
    const decision = row.endsWith("!") ? "deny" : "allow";
    audit.run(agent, row.replace("!", ""), args, decision, id, at);
  };
  for (const t of turns) {
    const agent = t.agent ?? "worker";
    message.run(t.id, t.id, agent, t.text ?? "hi", t.attempts ?? 1, at, at);
    turn.run(t.id, agent, t.text ?? "ok", at);
    for (const row of t.audit ?? []) addAudit(t.id, agent, row, t.args ?? "{}");
    for (const [i, data] of (t.steps ?? []).entries())
      step.run(t.id, i + 1, data);
  }
  for (const row of orphans) addAudit("ghost", "worker", row, "{}");
  db.close();
  return path;
}

async function run(...argv: string[]) {
  const out: string[] = [];
  const log: string[] = [];
  const code = await main(
    argv,
    (l) => out.push(l),
    (l) => log.push(l),
  );
  return { code, out, text: out.join("\n"), log: log.join("\n") };
}

const times = (n: number, row: string): string[] => Array(n).fill(row);

/** Live processes whose command line or folder is in the script's temp folder. */
function leftovers(): string[] {
  const found: string[] = [];
  for (const pid of readdirSync("/proc").filter((n) => /^\d+$/.test(n))) {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
      if (stat.slice(stat.lastIndexOf(")") + 2).startsWith("Z")) continue;
      const command = readFileSync(`/proc/${pid}/cmdline`, "utf8");
      const where = `${command}\n${readlinkSync(`/proc/${pid}/cwd`)}`;
      if (where.includes("infra-baseline-")) found.push(`${pid} ${command}`);
    } catch {
      // Gone, or not ours to read.
    }
  }
  return found;
}

// Generous limits: `pnpm check` runs this beside everything else.
describe("infra baseline", { timeout: 60_000 }, () => {
  it("takes nearest rank percentiles of unsorted samples, and null of none", () => {
    const values = Array.from({ length: 100 }, (_, i) => ((i * 37) % 100) + 1);
    expect(percentile(values, 50)).toBe(50);
    expect(percentile(values, 99)).toBe(99);
    expect(percentile([30, 10, 20], 50)).toBe(20);
    expect(summarize(values)).toEqual({
      n: 100,
      median: 50,
      p99: 99,
      max: 100,
    });
    expect(summarize([])).toBeNull();
  });

  it("counts the allowed changes of each turn, including turns with none", async () => {
    const path = database(
      [
        { id: "m1", audit: ["send_message", "send_message!", "tool:Bash"] },
        {
          id: "m2",
          audit: [
            "ask_human",
            "create_task",
            "update_task",
            "reply_task",
            "cancel_task",
          ],
        },
        { id: "m3", audit: ["tool:Bash"] },
        { id: "m4", audit: times(21, "send_message") },
        { id: "m5", audit: times(20, "send_message") },
      ],
      times(30, "send_message"),
    );
    const before = readFileSync(path);
    const result = await run("changes", "--db", path, "--json");
    expect(result.code).toBe(0);
    expect(JSON.parse(result.text)).toEqual({
      turns: 5,
      median: 5,
      p99: 21,
      max: 21,
      over20: 1,
      over20Share: 0.2,
      leftOut: 0,
    });
    expect(readFileSync(path).equals(before)).toBe(true);
  });

  it("reports the turn with the most bytes and the maximum of each column", async () => {
    const big = JSON.stringify({ text: "é".repeat(20_000) });
    const path = database([
      { id: "big", audit: ["send_message"], steps: [big] },
      {
        id: "busy",
        audit: [
          ...times(3, "send_message"),
          ...["create_task", "update_task", "reply_task", "cancel_task"],
          ...times(2, "ask_human"),
          "send_message!",
          "tool:Bash",
        ],
        steps: times(3, "{}"),
      },
    ]);
    const before = readFileSync(path);
    const result = await run("largest", "--db", path, "--json");
    expect(result.code).toBe(0);
    const report = JSON.parse(result.text);
    expect(report.turns).toBe(2);
    expect(report.largestByBytes).toEqual({
      messages: 1,
      taskChanges: 0,
      questions: 0,
      auditRows: 1,
      steps: 1,
      bytes: expect.any(Number),
    });
    expect(report.largestByBytes.bytes).toBeGreaterThanOrEqual(
      Buffer.byteLength(big),
    );
    expect(report.max).toEqual({
      messages: 3,
      taskChanges: 4,
      questions: 2,
      auditRows: 11,
      steps: 3,
      bytes: report.largestByBytes.bytes,
    });
    expect(readFileSync(path).equals(before)).toBe(true);
  });

  it("leaves a message tried more than once out of every number, and says how many", async () => {
    const path = database([
      { id: "once", attempts: 1, audit: ["send_message"], steps: ["{}"] },
      {
        id: "again",
        attempts: 2,
        audit: [
          ...times(30, "send_message"),
          "create_task",
          ...times(2, "ask_human"),
        ],
        steps: [JSON.stringify({ text: "x".repeat(20_000) }), "{}", "{}"],
      },
    ]);

    const changes = await run("changes", "--db", path, "--json");
    expect(changes.code).toBe(0);
    expect(JSON.parse(changes.text)).toEqual({
      turns: 1,
      median: 1,
      p99: 1,
      max: 1,
      over20: 0,
      over20Share: 0,
      leftOut: 1,
    });

    const largest = await run("largest", "--db", path, "--json");
    expect(largest.code).toBe(0);
    const report = JSON.parse(largest.text);
    const once = {
      messages: 1,
      taskChanges: 0,
      questions: 0,
      auditRows: 1,
      steps: 1,
      bytes: expect.any(Number),
    };
    expect(report).toMatchObject({ turns: 1, leftOut: 1 });
    expect(report.largestByBytes).toEqual(once);
    expect(report.max).toEqual(once);
    expect(report.max.bytes).toBe(report.largestByBytes.bytes);

    for (const command of ["changes", "largest"]) {
      const result = await run(command, "--db", path);
      expect(result.code).toBe(0);
      expect(result.out).toContain("1 turns left out: tried more than once");
    }
  });

  it("puts no stored text, agent name or database path in its reports", async () => {
    const secret = "zebra-secret-7731";
    const json = JSON.stringify({ text: secret });
    const path = database([
      {
        id: "m1",
        agent: "secretagent",
        audit: ["send_message"],
        args: json,
        steps: [json],
        text: secret,
      },
    ]);
    for (const command of ["changes", "largest"]) {
      for (const flags of [[], ["--json"]]) {
        const result = await run(command, "--db", path, ...flags);
        expect(result.code).toBe(0);
        expect(result.out.length).toBeGreaterThan(0);
        for (const hidden of [secret, "secretagent", path]) {
          expect(result.text).not.toContain(hidden);
        }
      }
    }
  });

  it("requires --db and an existing file, and creates nothing", async () => {
    const path = join(tempDir(), "absent.db");
    const here = readdirSync(".");
    for (const command of ["changes", "largest"]) {
      expect((await run(command)).code).not.toBe(0);
      expect((await run(command, "--db", path)).code).not.toBe(0);
    }
    expect(existsSync(path)).toBe(false);
    expect(readdirSync(".")).toEqual(here);
  });

  it("times the turn commit for the shape asked", async () => {
    const shape = [
      "--rounds",
      "3",
      "--messages",
      "1",
      "--task-changes",
      "1",
      "--questions",
      "1",
      "--audit",
      "5",
      "--steps",
      "2",
      "--step-bytes",
      "100",
    ];
    const result = await run("commit", ...shape, "--json");
    expect(result.code).toBe(0);
    const report = JSON.parse(result.text);
    expect(report.rounds).toBe(3);
    expect(report.shape).toEqual({
      messages: 1,
      taskChanges: 1,
      questions: 1,
      auditRows: 5,
      steps: 2,
      stepBytes: 100,
    });
    expect(report.ms.n).toBe(3);
    expect(report.ms.median).toBeGreaterThan(0);
    expect(report.ms.max).toBeGreaterThanOrEqual(report.ms.median);

    const table = await run("commit", ...shape);
    expect(table.code).toBe(0);
    expect(table.text).toContain("median");
  });

  it("loads a server given by --url and times each claim from its events", async () => {
    const streams: ServerResponse[] = [];
    const tokens: (string | undefined)[] = [];
    const posts: { to: string; body: string }[] = [];
    const emit = (event: { type: string } & Record<string, unknown>) => {
      for (const s of streams)
        s.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    };
    let started = 0;
    const server = createServer((req, res) => {
      tokens.push(req.headers.authorization);
      if (req.method === "GET" && req.url === "/api/events") {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.flushHeaders();
        streams.push(res);
        return;
      }
      if (req.method !== "POST" || req.url !== "/api/messages") {
        res.writeHead(404).end();
        return;
      }
      let raw = "";
      req.on("data", (chunk) => (raw += chunk));
      req.on("end", () => {
        posts.push(JSON.parse(raw));
        const id = `m${posts.length}`;
        res.writeHead(201, { "content-type": "application/json" });
        res.end(JSON.stringify({ id, thread: id }));
        emit({ type: "message_queued", message: { id } });
        setTimeout(() => {
          emit({ type: "turn_started", agent: "x", message: { id } });
          // Both finish only once both run, so the peak does not depend on timing.
          if (++started < 2) return;
          setTimeout(() => {
            for (const messageId of ["m1", "m2"]) {
              emit({
                type: "turn_finished",
                agent: "x",
                messageId,
                status: "done",
              });
            }
          }, 20);
        }, 20);
      });
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const result = await run(
        "load",
        "--url",
        url,
        "--token",
        "tok",
        "--turns",
        "2",
        "--rounds",
        "1",
        "--idle-seconds",
        "0",
        "--agents",
        "x",
        "--json",
      );
      expect(result.code).toBe(0);
      const { levels } = JSON.parse(result.text);
      expect(levels).toHaveLength(1);
      expect(levels[0]).toMatchObject({
        turns: 2,
        rounds: 1,
        running: 2,
        done: 2,
        failed: 0,
        pssMb: null,
        rssMb: null,
        cpuPercent: null,
      });
      expect(levels[0].claimMs.n).toBe(2);
      expect(posts.map((p) => p.to)).toEqual(["x", "x"]);
      expect(new Set(tokens)).toEqual(new Set(["Bearer tok"]));
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it("refuses a --url on port 7777 without a request", async () => {
    const fetched = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("no"));
    try {
      const result = await run(
        "load",
        "--url",
        "http://127.0.0.1:7777",
        "--token",
        "t",
      );
      expect(result.code).not.toBe(0);
      expect(fetched).not.toHaveBeenCalled();
    } finally {
      fetched.mockRestore();
    }
  });

  it("writes the bench agents for a server started elsewhere", async () => {
    const dir = tempDir();
    expect((await run("agents", "--dir", dir)).code).toBe(0);
    const names = Array.from({ length: 8 }, (_, i) => `bench-${i + 1}`);
    expect(readdirSync(dir).sort()).toEqual(names);
    const agent = readFileSync(join(dir, "bench-8", "agent.md"), "utf8");
    // The scripted CLI never finishes a claude-sdk turn.
    expect(agent).toContain("runner: claude-cli");
    expect((await run("agents")).code).toBe(2);
  });

  // `leftovers` reads /proc.
  it.runIf(process.platform === "linux")(
    "loads its own server and leaves no process behind",
    {
      timeout: 300_000,
    },
    async () => {
      const result = await run(
        "load",
        "--turns",
        "0,1",
        "--rounds",
        "1",
        "--idle-seconds",
        "1",
        "--timeout-seconds",
        "180",
        "--json",
      );
      expect(result.code, result.log).toBe(0);
      const [idle, level] = JSON.parse(result.text).levels;
      expect(level).toMatchObject({ done: 1, failed: 0, running: 1 });
      expect(level.claimMs.n).toBe(1);
      expect(level.pssMb.max).toBeGreaterThan(idle.pssMb.max);
      await expect.poll(leftovers, { timeout: 15_000 }).toEqual([]);
    },
  );
});
