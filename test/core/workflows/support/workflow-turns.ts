// Turns that call the tool `workflow` through the real chain and the real gate.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import { FsAgentFolderReader } from "../../../../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import { EventBus } from "../../../../src/adapters/out/memory/event-bus.ts";
import { RegistryToolOfferReader } from "../../../../src/adapters/out/registry/registry-tool-offer.reader.ts";
import { SqliteDatabase } from "../../../../src/adapters/out/sqlite/sqlite-database.ts";
import {
  RunToolCallCommand,
  type ToolScope,
} from "../../../../src/core/engine/run-tool-call/run-tool-call.command.ts";
import { RunToolCallUseCase } from "../../../../src/core/engine/run-tool-call/run-tool-call.use-case.ts";
import { newEffects } from "../../../../src/core/engine/run-tool-call/turn-effects.ts";
import type { AuditEntry } from "../../../../src/core/gate/domain/model/audit-entry.ts";
import { systemClock } from "../../../clock.ts";
import { hostPorts } from "../../../ports.ts";
import { prolog } from "../../../prolog.ts";
import { fsProject, projectDeps } from "../../../support/agents.ts";
import { enqueue } from "../../../support/messages.ts";
import { moveTask, seedTask } from "../../../support/seed-task.ts";
import { withTasks } from "../../../support/tasks.ts";

export type TurnOptions = {
  agent?: string;
  /** The task the turn works on; without one the thread is no task. */
  task?: string;
  /** Who the turn answers; the human by default. */
  from?: string;
  tainted?: boolean;
  recommended?: string[];
  path?: "native" | "agentbus";
};

/** `null` is a server without the option. */
export function turns(
  optedIn: ((tool: string, agent: string) => boolean) | null = () => true,
) {
  const root = mkdtempSync(join(tmpdir(), "workflow-tool-"));
  const agentsDir = join(root, "agents");
  const repo = (name: string) => {
    const dir = join(root, "repos", name);
    mkdirSync(dir, { recursive: true });
    return dir;
  };
  const agent = (id: string, extra: string) => {
    mkdirSync(join(agentsDir, id, "rules"), { recursive: true });
    writeFileSync(
      join(agentsDir, id, "agent.md"),
      `---\n${extra}\ncan_message: [builder, reviewer]\naccepts_tasks_from: ["*"]\n---\nYou are ${id}.\n`,
    );
  };
  agent("planner", "model: m");
  agent("builder", "model: m");
  agent("reviewer", `runner: claude-cli\nworkspace: ${repo("alpha")}`);
  agent("blocked", "model: m");
  agent("judge", "model: m\njudges_evals: true");
  writeFileSync(
    join(agentsDir, "blocked", "rules", "own.pl"),
    "uses(no_workflows).\n",
  );

  const store = new SqliteDatabase(join(root, "agents.db"));
  onTestFinished(() => {
    store.close();
    rmSync(root, { recursive: true, force: true });
  });
  const gate = prolog(agentsDir, {
    granted: (id, key) => !!store.approvals.grantFor(id as never, key),
  }).gate;
  const events = new EventBus();
  const project = fsProject(agentsDir);
  const toolOffers = new RegistryToolOfferReader(store, optedIn ?? undefined);
  const memoryRoot = join(root, "data", "memory");
  const written: AuditEntry[] = [];
  // With the run engine's ports: a start asks the gate for each agent.
  const deps = withTasks({
    store,
    gate,
    project,
    events,
    clock: systemClock,
    ...hostPorts,
    memoryRoot,
  });
  const useCase = new RunToolCallUseCase({
    toolOffers,
    auditLog: { audit: (e) => void written.push(e) },
    gate,
    events,
    clock: systemClock,
    ...hostPorts,
    features: deps.features,
    ...projectDeps(project),
    approvals: deps.approvals,
    tasks: deps.tasks,
  });

  /** A working task of `agent` in the repo `name`. */
  const task = (name = "alpha", agentId = "planner", parent?: string) => {
    const made = seedTask(store.tasks, {
      agent: agentId,
      requestedBy: parent ? "planner" : "human",
      input: "work",
      workspace: repo(name),
      ...(parent && { parentTaskId: parent, replyThread: `task:${parent}` }),
    });
    moveTask(store.tasks, made.id, "working");
    return made.id;
  };

  const spec = (id: string) => {
    const folder = new FsAgentFolderReader({
      dir: join(agentsDir, id),
      memoryRoot,
    });
    return { folder, spec: folder.load() };
  };

  let calls = 0;
  const turn = (options: TurnOptions = {}) => {
    const id = options.agent ?? "planner";
    const thread = options.task ? `task:${options.task}` : "t1";
    const { folder, spec: loaded } = spec(id);
    const trigger = enqueue(store, {
      thread,
      from: (options.from ?? "human") as "human",
      to: id,
      kind: options.task ? "task" : "tell",
      body: "go",
      hops: 0,
    });
    const scope: ToolScope = {
      trigger,
      spec: options.recommended
        ? {
            ...loaded,
            workflows: options.recommended.map((name) => ({ name }) as never),
          }
        : loaded,
      agent: folder,
      tools: new Map(),
      thread: {
        id: thread,
        hops: 0,
        turns: 0,
        ...(options.tainted && { tainted: true }),
      },
    };
    const effects = newEffects();
    const call = async (
      args: Record<string, unknown>,
      name = "workflow",
    ): Promise<string> => {
      const result: unknown = await useCase.execute(
        new RunToolCallCommand(
          { id: `c${++calls}`, name, args },
          effects,
          scope,
          options.path ?? "native",
        ),
      );
      if (typeof result === "string") return result;
      const { content } = result as { content?: unknown };
      return typeof content === "string" ? content : JSON.stringify(result);
    };
    return { call, effects };
  };

  const { features } = deps;
  const { tasks } = deps;
  return {
    root,
    store,
    toolOffers,
    written,
    task,
    turn,
    spec,
    features,
    tasks,
  };
}
