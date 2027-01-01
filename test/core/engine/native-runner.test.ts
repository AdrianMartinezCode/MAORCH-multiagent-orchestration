// Pins the native turn as a whole: what `NativeRunner.deliver` asks of its ports.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
} from "vitest";
import { FsAgentFolderReader } from "../../../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import {
  FakeModel,
  type FakeScript,
} from "../../../src/adapters/out/fake/fake-model.ts";
import { RegistryToolOfferReader } from "../../../src/adapters/out/registry/registry-tool-offer.reader.ts";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { SqliteUnitOfWork } from "../../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import type {
  CapabilityGateway,
  CapabilitySession,
} from "../../../src/core/agent/ports/out/capability.gateway.ts";
import type { CommitTurnCommand } from "../../../src/core/engine/commit-turn/commit-turn.command.ts";
import type { CommitTurnPort } from "../../../src/core/engine/commit-turn/commit-turn.port.ts";
import type { ReleaseTurnCommand } from "../../../src/core/engine/release-turn/release-turn.command.ts";
import type { ReleaseTurnPort } from "../../../src/core/engine/release-turn/release-turn.port.ts";
import { ReleaseTurnUseCase } from "../../../src/core/engine/release-turn/release-turn.use-case.ts";
import type { RunToolCallCommand } from "../../../src/core/engine/run-tool-call/run-tool-call.command.ts";
import type { RunToolCallPort } from "../../../src/core/engine/run-tool-call/run-tool-call.port.ts";
import { NativeRunner } from "../../../src/core/engine/runners/native.runner.ts";
import type { ThreadContext } from "../../../src/core/gate/domain/model/gate-input.ts";
import type { Message } from "../../../src/core/message/domain/model/message.ts";
import type { GetThreadContextPort } from "../../../src/core/message/ports/in/get-thread-context.port.ts";
import type { GetThreadContextQuery } from "../../../src/core/message/queries/get-thread-context/get-thread-context.query.ts";
import type { ModelEvent } from "../../../src/core/model/domain/model/model-call.ts";
import type { ChargeTaskCommand } from "../../../src/core/task/commands/charge-task/charge-task.command.ts";
import type { ChargeTaskPort } from "../../../src/core/task/ports/in/charge-task.port.ts";
import type { TurnResult } from "../../../src/core/turn/domain/model/turn.ts";
import { systemClock } from "../../clock.ts";
import { enqueue } from "../../support/messages.ts";
import { installProbes } from "../../support/probe-feature.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";

class FakeChargeTask implements ChargeTaskPort {
  readonly charges: { thread: string; costUsd: number | undefined }[] = [];
  execute({ thread, costUsd }: ChargeTaskCommand): void {
    this.charges.push({ thread, costUsd });
  }
}

class FakeCommitTurn implements CommitTurnPort {
  readonly commands: CommitTurnCommand[] = [];
  failure: Error | undefined;
  constructor(private readonly log: string[]) {}
  execute(command: CommitTurnCommand): Message[] {
    this.log.push("commit");
    this.commands.push(command);
    if (this.failure) throw this.failure;
    return [];
  }
}

/** Holds the call for the commit, as the real use case does. */
class FakeRunToolCall implements RunToolCallPort {
  onRun: () => void = () => {};
  constructor(private readonly log: string[]) {}
  async execute({ call, effects }: RunToolCallCommand): Promise<string> {
    this.log.push(`run ${call.name}`);
    const result = `result of ${call.name}`;
    effects.toolCalls.push(call);
    effects.steps.push({
      kind: "tool_call",
      name: call.name,
      args: call.args,
      result,
    });
    this.onRun();
    return result;
  }
}

class FakeThreadContext implements GetThreadContextPort {
  execute({ message }: GetThreadContextQuery): ThreadContext {
    return {
      id: message.thread,
      hops: message.hops,
      turns: 0,
      tainted: false,
    };
  }
}

/** The real release, recording what it was asked. */
class RecordingReleaseTurn implements ReleaseTurnPort {
  readonly errors: string[] = [];
  constructor(private readonly store: SqliteDatabase) {}
  execute(command: ReleaseTurnCommand): TurnResult {
    this.errors.push(command.error);
    return new ReleaseTurnUseCase(
      new SqliteUnitOfWork(this.store),
      this.store,
    ).execute(command);
  }
}

class FakeCapabilities implements CapabilityGateway {
  closes = 0;
  constructor(private readonly log: string[]) {}
  prompt(): string {
    return "";
  }
  async open(): Promise<CapabilitySession> {
    this.log.push("capabilities open");
    return {
      specs: [],
      has: () => false,
      call: async () => "",
      close: async () => {
        this.closes += 1;
        this.log.push("capabilities close");
      },
    };
  }
}

const newFakes = (root: string) => {
  const log: string[] = [];
  const store = new SqliteDatabase(join(root, "agents.db"));
  return {
    root,
    log,
    store,
    model: new FakeModel([]),
    events: new RecordingEvents((e) => log.push(`event ${e.type}`)),
    capabilities: new FakeCapabilities(log),
    chargeTask: new FakeChargeTask(),
    commitTurn: new FakeCommitTurn(log),
    releaseTurn: new RecordingReleaseTurn(store),
    runToolCall: new FakeRunToolCall(log),
    getThreadContext: new FakeThreadContext(),
  };
};
type Fakes = ReturnType<typeof newFakes>;

/** The only place that builds the runner. */
const nativeRunner = (fakes: Fakes) =>
  new NativeRunner(
    fakes.store,
    fakes.store.tasks,
    { get: () => fakes.model },
    fakes.capabilities,
    fakes.getThreadContext,
    fakes.runToolCall,
    new RegistryToolOfferReader(fakes.store),
    fakes.commitTurn,
    fakes.releaseTurn,
    fakes.chargeTask,
    systemClock,
    fakes.events,
  );

const { text, toolCall } = FakeModel;

const done = (costUsd: number): ModelEvent => ({
  type: "done",
  served: { name: "m", provider: "p", model: "id" },
  costUsd,
});

const unreadable: ModelEvent = {
  type: "tool_call",
  call: { id: "bad", name: "broken", args: {}, invalid: "bad json" },
};

describe("NativeRunner", () => {
  let root: string;
  let fakes: Fakes;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "native-runner-test-"));
    fakes = newFakes(root);
  });

  afterEach(() => {
    fakes.store.close();
    rmSync(root, { recursive: true, force: true });
  });

  /** A claimed message for an agent running on `script`. */
  const start = (
    script: FakeScript,
    opts: {
      capabilities?: boolean;
      signal?: AbortSignal;
      thread?: string;
    } = {},
  ) => {
    fakes.model = new FakeModel(script);
    const dir = join(root, "agents", "writer");
    mkdirSync(dir, { recursive: true });
    const capabilities = opts.capabilities ? "capabilities: [browser]\n" : "";
    writeFileSync(
      join(dir, "agent.md"),
      `---\nmodel: m\ncan_message: []\n${capabilities}---\nYou are writer.\n`,
    );
    enqueue(fakes.store, {
      thread: opts.thread ?? "t1",
      from: "human",
      to: "writer",
      kind: "tell",
      body: "go",
      hops: 0,
    });
    const message = fakes.store.claimNext("writer");
    if (!message) throw new Error("nothing to claim");
    const agent = new FsAgentFolderReader({
      dir,
      memoryRoot: join(root, "data", "memory"),
    });
    return {
      message,
      deliver: () => nativeRunner(fakes).deliver(message, agent, opts.signal),
    };
  };

  /** Each way a turn can fail after spending, with what it spent. */
  const failures: {
    name: string;
    costUsd: number;
    commits: number;
    error: string;
    arrange: () => { script: FakeScript; signal?: AbortSignal };
  }[] = [
    {
      name: "the model throws in a later round",
      costUsd: 0.25,
      commits: 0,
      error: "model down",
      arrange: () => ({
        script: (_req, call) => {
          if (call === 1) throw new Error("model down");
          return [toolCall("look", {}), done(0.25)];
        },
      }),
    },
    {
      name: "the signal is aborted during a round",
      costUsd: 0.75,
      commits: 0,
      error: "stop",
      arrange: () => {
        const abort = new AbortController();
        let runs = 0;
        fakes.runToolCall.onRun = () => {
          runs += 1;
          if (runs === 2) abort.abort(new Error("stop"));
        };
        return {
          signal: abort.signal,
          script: [
            [toolCall("look", {}), done(0.25)],
            [toolCall("look", {}), done(0.5)],
          ],
        };
      },
    },
    {
      name: "the signal is aborted after the last round",
      costUsd: 0.75,
      commits: 0,
      error: "stop",
      arrange: () => {
        const abort = new AbortController();
        return {
          signal: abort.signal,
          script: (_req, call) => {
            if (call === 0) return [toolCall("look", {}), done(0.25)];
            abort.abort(new Error("stop"));
            return [text("done"), done(0.5)];
          },
        };
      },
    },
    {
      name: "the commit throws",
      costUsd: 0.75,
      commits: 1,
      error: "commit broke",
      arrange: () => {
        fakes.commitTurn.failure = new Error("commit broke");
        return {
          script: [
            [toolCall("look", {}), done(0.25)],
            [text("done"), done(0.5)],
          ],
        };
      },
    },
  ];

  describe.each(failures)("when $name", (failure) => {
    const run = async () => {
      const { script, signal } = failure.arrange();
      const turn = start(script, {
        capabilities: true,
        ...(signal && { signal }),
      });
      return { turn, result: await turn.deliver() };
    };

    it("charges the run's cost once and commits nothing more", async () => {
      await run();
      expect(fakes.chargeTask.charges).toEqual([
        { thread: "t1", costUsd: failure.costUsd },
      ]);
      expect(fakes.commitTurn.commands).toHaveLength(failure.commits);
    });

    it("releases the message back to the queue", async () => {
      const { turn, result } = await run();
      expect(result).toStrictEqual({
        status: "released",
        error: failure.error,
      });
      expect(fakes.releaseTurn.errors).toEqual([failure.error]);
      expect(fakes.store.get(turn.message.id)?.status).toBe("queued");
    });

    it("closes the capability session once", async () => {
      await run();
      expect(fakes.capabilities.closes).toBe(1);
    });
  });

  it("does not charge a turn that commits, and closes its capabilities once", async () => {
    const turn = start([[text("done"), done(0.5)]], { capabilities: true });
    await expect(turn.deliver()).resolves.toStrictEqual({
      status: "done",
      output: "done",
    });
    expect(fakes.chargeTask.charges).toEqual([]);
    expect(fakes.commitTurn.commands).toHaveLength(1);
    expect(fakes.releaseTurn.errors).toEqual([]);
    expect(fakes.capabilities.closes).toBe(1);
  });

  it("offers the model a tool only in the turns it is offered in", async () => {
    onTestFinished(installProbes().remove);
    const probeNames = async (thread: string) => {
      await start([[text("done")]], { thread }).deliver();
      // The fake commit completes nothing: free the agent for the next claim.
      fakes.store.cancelThread(thread, "seen");
      return fakes.model.requests[0]?.tools
        ?.map((t) => t.name)
        .filter((n) => n.endsWith("_probe"));
    };

    expect(await probeNames("t1")).toEqual(["plain_probe"]);
    expect(await probeNames("offered-to-writer")).toEqual([
      "gated_probe",
      "plain_probe",
    ]);
  });

  it("reports a message cancelled during the round as cancelled", async () => {
    const turn = start(() => {
      fakes.store.cancelThread("t1", "cancelled by the human");
      throw new Error("model down");
    });
    await expect(turn.deliver()).resolves.toStrictEqual({
      status: "cancelled",
      error: "cancelled by the human",
    });
    expect(fakes.store.get(turn.message.id)?.status).toBe("failed");
  });

  it("runs the rounds in order and commits what they produced", async () => {
    const first = toolCall("one", { n: 1 });
    const second = toolCall("two", { n: 2 });
    const third = toolCall("three", { n: 3 });
    const replies: ModelEvent[][] = [
      [text("looking"), first, second],
      [third],
      [
        text("done"),
        { type: "done", usage: { inputTokens: 3, outputTokens: 4 } },
      ],
    ];
    const turn = start(
      (_req, call) => {
        fakes.log.push(`model request ${call + 1}`);
        return replies[call] ?? [];
      },
      { capabilities: true },
    );

    await turn.deliver();

    expect(fakes.log).toEqual([
      "capabilities open",
      "event model_call",
      "model request 1",
      "run one",
      "run two",
      "event model_call",
      "model request 2",
      "run three",
      "event model_call",
      "model request 3",
      "event turn_metrics",
      "capabilities close",
      "commit",
    ]);
    const committed = fakes.commitTurn.commands[0]?.turn;
    expect(committed?.output).toBe("looking\ndone");
    expect(committed?.trigger).toEqual(turn.message);
    expect(committed?.agent).toBe("writer");
    expect(committed?.toolCalls.map((c) => c.name)).toEqual([
      "one",
      "two",
      "three",
    ]);
    const toolStep = (name: string, n: number) => ({
      kind: "tool_call",
      name,
      args: { n },
      result: `result of ${name}`,
    });
    expect(committed?.steps).toStrictEqual([
      {
        kind: "model_call",
        round: 1,
        text: "looking",
        calls: ["one", "two"],
      },
      toolStep("one", 1),
      toolStep("two", 2),
      { kind: "model_call", round: 2, calls: ["three"] },
      toolStep("three", 3),
      { kind: "model_call", round: 3, text: "done" },
    ]);
    const callOf = (event: ModelEvent) => {
      if (event.type !== "tool_call") throw new Error("not a tool call");
      return event.call;
    };
    const toolMessage = (event: ModelEvent) => ({
      role: "tool",
      toolCallId: callOf(event).id,
      content: `result of ${callOf(event).name}`,
    });
    expect(fakes.model.requests[2]?.messages).toEqual([
      { role: "system", content: expect.stringContaining("You are writer.") },
      { role: "user", content: expect.stringContaining("go") },
      {
        role: "assistant",
        content: "looking",
        toolCalls: [callOf(first), callOf(second)],
      },
      toolMessage(first),
      toolMessage(second),
      { role: "assistant", content: "", toolCalls: [callOf(third)] },
      toolMessage(third),
    ]);
  });

  describe.each([
    { name: "without capabilities", capabilities: false, limit: 5 },
    { name: "with capabilities", capabilities: true, limit: 25 },
  ])("the round limit $name", ({ capabilities, limit }) => {
    const calls = limit + 1;

    it(`commits with a stop note after ${limit} tool rounds`, async () => {
      const turn = start(() => [toolCall("look", {}), done(0.125)], {
        capabilities,
      });
      const note = `[stopped: more than ${limit} tool rounds]`;
      await expect(turn.deliver()).resolves.toStrictEqual({
        status: "done",
        output: note,
      });
      expect(fakes.model.requests).toHaveLength(calls);
      expect(fakes.commitTurn.commands[0]?.turn.output).toBe(note);
      expect(fakes.commitTurn.commands[0]?.turn.toolCalls).toHaveLength(limit);
      expect(fakes.chargeTask.charges).toEqual([]);
    });

    it(`fails when no call of ${limit} rounds could be read`, async () => {
      const turn = start(() => [unreadable, done(0.125)], { capabilities });
      await expect(turn.deliver()).resolves.toStrictEqual({
        status: "released",
        error: `stopped after ${limit} tool rounds: bad json`,
      });
      expect(fakes.model.requests).toHaveLength(calls);
      expect(fakes.commitTurn.commands).toEqual([]);
      expect(fakes.chargeTask.charges).toEqual([
        { thread: "t1", costUsd: calls * 0.125 },
      ]);
    });
  });
});
