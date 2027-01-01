import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type CapabilityConnector,
  McpCapabilityGateway,
} from "../src/adapters/out/capabilities/session.ts";
import { FsAgentFolderReader as Agent } from "../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import {
  FakeModel,
  type FakeScript,
} from "../src/adapters/out/fake/fake-model.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { AgentId } from "../src/core/agent/domain/model/agent-id.ts";
import type { RunningTurnRegistry } from "../src/core/engine/running-turn.registry.ts";
import type { ActionPolicy } from "../src/core/gate/ports/out/action.policy.ts";
import type { ChatMessage } from "../src/core/model/domain/model/model-call.ts";
import type { EventPublisher } from "../src/core/shared/event.publisher.ts";
import type { TurnOutcome } from "../src/core/turn/domain/model/turn.ts";
import type { NoteReviewerGateway } from "../src/features/feedback/ports/out/note-reviewer.gateway.ts";
import {
  dispatcherProcess,
  nativeRunnerModule,
} from "../src/main/engine.module.ts";
import type { Repositories } from "../src/main/repositories.ts";
import { systemClock } from "./clock.ts";
import { hostPorts } from "./ports.ts";
import { prolog } from "./prolog.ts";
import { fsProject, projectDeps } from "./support/agents.ts";
import { enqueue } from "./support/messages.ts";
import { approvalApi, taskApi, taskPorts } from "./support/tasks.ts";
import { withToolCalls } from "./support/tool-calls.ts";

export const { text, toolCall } = FakeModel;
export const send = (to: string, body: string) =>
  toolCall("send_message", { to, body });

export const lastToolResult = (messages: ChatMessage[]) => {
  const last = messages.at(-1);
  return last?.role === "tool" ? last.content : undefined;
};

/** A temp folder with `agents/` and a SQLite file; call `cleanup()` after each test. */
export class Harness {
  readonly root = mkdtempSync(join(tmpdir(), "loop-test-"));
  readonly dbPath = join(this.root, "agents.db");
  store = new SqliteDatabase(this.dbPath);
  /** Who reviews a proposed note in the dispatchers made next; none asks the human. */
  noteReviewer?: NoteReviewerGateway | undefined;

  writeAgent(id: string, canMessage: string[], prompt = `You are ${id}.`) {
    const dir = join(this.root, "agents", id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "agent.md"),
      `---\nmodel: ${id}-model\ncan_message: [${canMessage.join(", ")}]\n---\n${prompt}\n`,
    );
    return dir;
  }

  /**
   * A runner over planner and writer, plus any other agent a script names
   * (written with no messaging edges), each with its own scripted FakeModel.
   */
  setup(
    scripts: Record<AgentId, FakeScript>,
    opts: {
      plannerCanMessage?: string[];
      store?: Repositories;
      events?: EventPublisher;
      /** Wraps the Prolog gate, e.g. to force a turn decision. */
      gate?: (gate: ActionPolicy) => ActionPolicy;
      /** Rules other than rules/ (one folder per test file, see prolog.ts). */
      rulesDir?: string;
      /** Running turns a test can cancel (ADR 0058). */
      cancels?: RunningTurnRegistry;
      /** Starts capability servers (ADR 0100); a fake in tests. */
      connect?: CapabilityConnector;
    } = {},
  ) {
    this.writeAgent("planner", opts.plannerCanMessage ?? ["writer"]);
    this.writeAgent("writer", ["planner"]);
    const ids = [...new Set(["planner", "writer", ...Object.keys(scripts)])];
    for (const id of ids.slice(2)) this.writeAgent(id, []);
    const fakes = new Map(
      Object.entries(scripts).map(([id, s]) => [
        `${id}-model`,
        new FakeModel(s),
      ]),
    );
    const agents = new Map(
      ids.map((id) => [
        id,
        new Agent({
          dir: join(this.root, "agents", id),
          // Never the real data/memory under the process root (ADR 0125).
          memoryRoot: join(this.root, "data", "memory"),
        }),
      ]),
    );
    const outcomes: TurnOutcome[] = [];
    const store = opts.store ?? this.store;
    const real = prolog(join(this.root, "agents"), {
      ...(opts.rulesDir && { rulesDir: opts.rulesDir }),
      granted: (agent, key) => store.approvals.grantFor(agent, key) !== null,
    }).gate;
    const gate = opts.gate ? opts.gate(real) : real;
    const project = fsProject(join(this.root, "agents"));
    const { native } = nativeRunnerModule(
      withToolCalls({
        clock: systemClock,
        store,
        gate,
        noteReviewer: this.noteReviewer,
        models: {
          get: (alias: string) => {
            const fake = fakes.get(alias);
            if (!fake) throw new Error(`no fake model for ${alias}`);
            return fake;
          },
        },
        ...(opts.events && { events: opts.events }),
        ...hostPorts,
        ...projectDeps(project),
        approvals: approvalApi({ store, events: opts.events }),
        ...(opts.connect && {
          capabilities: new McpCapabilityGateway(opts.connect),
        }),
        tasks: taskApi({
          store,
          gate,
          project,
          clock: systemClock,
          events: opts.events,
          ...hostPorts,
        }),
      }),
    );
    const runner = dispatcherProcess({
      clock: systemClock,
      store,
      tasks: taskPorts(store, opts.events),
      agents: (id) => agents.get(id),
      runners: { native },
      gate,
      onTurn: (o) => outcomes.push(o),
      ...(opts.events && { events: opts.events }),
      ...(opts.cancels && { cancels: opts.cancels }),
    });
    return {
      runner,
      outcomes,
      fake: (id: AgentId) => fakes.get(`${id}-model`) as FakeModel,
    };
  }

  fromHuman(to: string, body: string, thread = "t1") {
    return enqueue(this.store, {
      thread,
      from: "human",
      to,
      kind: "tell",
      body,
      hops: 0,
    });
  }

  /** Closes the store and opens the same file again, like a process restart. */
  reopen() {
    this.store.close();
    this.store = new SqliteDatabase(this.dbPath);
  }

  cleanup() {
    this.store.close();
    rmSync(this.root, { recursive: true, force: true });
  }
}

/** Makes the next saved turn throw, simulating a crash before the turn commits. */
export function crashOnNextCommit(s: SqliteDatabase): Repositories {
  let armed = true;
  return new Proxy(s, {
    get(target, prop, receiver) {
      if (prop === "turns" && armed) {
        const turns: Repositories["turns"] = {
          steps: (id) => target.turns.steps(id),
          subagentSteps: (id) => target.turns.subagentSteps(id),
          // Written, then lost with the transaction. A use case keeps this
          // object, so only its first save crashes.
          save: (turn, steps) => {
            target.turns.save(turn, steps);
            if (!armed) return;
            armed = false;
            throw new Error("crash before commit");
          },
        };
        return turns;
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
