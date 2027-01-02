import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../src/adapters/out/sqlite/schema.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import {
  lockDatabase,
  lockPath,
  processAlive,
} from "../src/adapters/out/system/server-lock.ts";
import { ListSubtasksUseCase } from "../src/core/task/queries/list-subtasks/list-subtasks.use-case.ts";
import { main } from "../src/main/cli-main.ts";
import { run } from "../src/main/run.ts";
import { workflowModule } from "../src/main/workflow.module.ts";
import { fsProject, projectDeps } from "./support/agents.ts";
import { enqueue } from "./support/messages.ts";
import { approvalApi, featuresApi, taskPorts } from "./support/tasks.ts";

let root: string;
let db: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "server-lock-"));
  db = join(root, "agents.db");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("lockDatabase", () => {
  it("writes the pid and removes the file on release", () => {
    const lock = lockDatabase(db, 1234, () => true);
    expect(readFileSync(lockPath(db), "utf8").trim()).toBe("1234");
    lock.release();
    expect(existsSync(lockPath(db))).toBe(false);
  });

  it("refuses while another running process holds it", () => {
    lockDatabase(db, 1234, () => true);
    expect(() => lockDatabase(db, 5678, () => true)).toThrow(
      /another server \(pid 1234\)/,
    );
    expect(readFileSync(lockPath(db), "utf8").trim()).toBe("1234");
  });

  it("takes over a file left by a process that is gone", () => {
    lockDatabase(db, 1234, () => true);
    const lock = lockDatabase(db, 5678, (pid) => pid !== 1234);
    expect(readFileSync(lockPath(db), "utf8").trim()).toBe("5678");
    lock.release();
  });

  it("release leaves a lock another process took over", () => {
    const stale = lockDatabase(db, 1234, () => true);
    lockDatabase(db, 5678, (pid) => pid !== 1234);
    stale.release();
    expect(readFileSync(lockPath(db), "utf8").trim()).toBe("5678");
  });

  it("processAlive knows this process", () => {
    expect(processAlive(process.pid)).toBe(true);
  });

  const thrown = (fn: () => unknown): string => {
    try {
      fn();
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
    return "did not throw";
  };

  it("throws naming the path and reason for a lock it cannot read, and leaves it", () => {
    mkdirSync(lockPath(db));
    const message = thrown(() => lockDatabase(db, 5678, () => false));
    expect(message).toContain(lockPath(db));
    expect(message).toContain("EISDIR");
    expect(existsSync(lockPath(db))).toBe(true);
  });

  it.each(["", "abc"])(
    "throws for a new lock holding %j instead of a pid, and leaves it",
    (content) => {
      writeFileSync(lockPath(db), content);
      expect(thrown(() => lockDatabase(db, 5678, () => false))).toContain(
        lockPath(db),
      );
      expect(readFileSync(lockPath(db), "utf8")).toBe(content);
    },
  );

  it.each(["", "abc", "\0\0\0"])(
    "takes over an old lock holding %j instead of a pid, as a power cut leaves it",
    (content) => {
      writeFileSync(lockPath(db), content);
      const before = new Date(Date.now() - 60_000);
      utimesSync(lockPath(db), before, before);
      const lock = lockDatabase(db, 5678, () => false);
      expect(readFileSync(lockPath(db), "utf8").trim()).toBe("5678");
      lock.release();
    },
  );

  it("release removes nothing when the lock became unreadable", () => {
    const lock = lockDatabase(db, 1234, () => true);
    rmSync(lockPath(db));
    mkdirSync(lockPath(db));
    expect(() => lock.release()).not.toThrow();
    expect(existsSync(lockPath(db))).toBe(true);
  });

  it("takes over a lock holding its own pid", () => {
    writeFileSync(lockPath(db), "1234\n");
    const lock = lockDatabase(db, 1234, () => true);
    lock.release();
    expect(existsSync(lockPath(db))).toBe(false);
  });
});

describe("a second server on the same database", () => {
  async function runOnce() {
    const agents = join(root, "agents");
    mkdirSync(join(agents, "planner"), { recursive: true });
    writeFileSync(
      join(agents, "planner", "agent.md"),
      "---\nmodel: default\ncan_message: []\n---\nYou are planner.\n",
    );
    const err: string[] = [];
    const code = await main(["run", "--once", "--db", db, "--agents", agents], {
      out: () => {},
      err: (l) => err.push(l),
    });
    return { code, err };
  }

  it("exits without requeueing the turns the first one is running", async () => {
    const store = new SqliteDatabase(db);
    enqueue(store, {
      thread: "t1",
      from: "human",
      to: "planner",
      kind: "tell",
      body: "hi",
      hops: 0,
    });
    const claimed = store.claimNext();
    store.close();
    // The first server: a running process that is not this one.
    writeFileSync(lockPath(db), `${process.ppid}\n`);

    const { code, err } = await runOnce();

    expect(code).toBe(1);
    expect(err.join("\n")).toMatch(/another server/);
    const after = new SqliteDatabase(db);
    expect(after.get(claimed?.id as string)?.status).toBe("claimed");
    after.close();
  });

  it("serve that fails on the lock neither strips old steps nor marks the repair done", async () => {
    const seeded = openDatabase(db);
    seeded
      .prepare(
        "INSERT INTO turn_steps (message_id, seq, kind, data_json) VALUES ('m1', 0, 'tool_call', ?)",
      )
      .run(
        JSON.stringify({
          name: "Bash",
          args: {},
          decision: { decision: "deny", rule: "r1", detail: { trace: "t" } },
        }),
      );
    seeded.close();
    writeFileSync(lockPath(db), `${process.ppid}\n`);

    const err: string[] = [];
    const code = await main(
      [
        "serve",
        "--port",
        "17999",
        "--db",
        db,
        "--agents",
        join(root, "agents"),
      ],
      { out: () => {}, err: (l) => err.push(l) },
    );

    expect(code).toBe(1);
    expect(err.join("\n")).toMatch(/another server/);
    const after = openDatabase(db);
    const flag = after
      .prepare("SELECT value_json FROM settings WHERE key = 'steps-repair'")
      .get();
    const step = after
      .prepare("SELECT data_json FROM turn_steps WHERE message_id = 'm1'")
      .get() as { data_json: string };
    after.close();
    expect(flag).toBeUndefined();
    expect(JSON.parse(step.data_json).decision.detail).toBeDefined();
  });

  it("the server takes the lock, then repairs, then recovers", async () => {
    const store = new SqliteDatabase(db);
    const order: string[] = [];
    const recover = store.recover.bind(store);
    store.recover = () => {
      order.push("recover");
      return recover();
    };
    const agents = join(root, "agents");
    mkdirSync(join(agents, "planner"), { recursive: true });
    writeFileSync(
      join(agents, "planner", "agent.md"),
      "---\nmodel: default\ncan_message: []\n---\nYou are planner.\n",
    );
    await run(
      {
        store,
        tasks: taskPorts(store),
        approvals: approvalApi({ store }),
        db,
        ...projectDeps(fsProject(agents)),
        features: featuresApi({ store, project: fsProject(agents) }),
        workflowViews: workflowModule({
          listSubtasks: new ListSubtasksUseCase(store.tasks),
          store,
          ...projectDeps(fsProject(agents)),
        }),
        out: () => {},
        repair: () => order.push(`repair, locked: ${existsSync(lockPath(db))}`),
      },
      { once: true },
    );
    store.close();
    expect(order).toEqual(["repair, locked: true", "recover"]);
  });

  it("frees the lock when it ends", async () => {
    const { code } = await runOnce();
    expect(code).toBe(0);
    expect(existsSync(lockPath(db))).toBe(false);
  });
});
