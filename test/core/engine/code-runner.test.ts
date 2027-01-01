// Pins the code turn as a whole: what `CodeRunner.deliver` asks of its ports.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FsAgentFolderReader } from "../../../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { SqliteUnitOfWork } from "../../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import { systemIds } from "../../../src/adapters/out/system/ids.ts";
import type { CommitTurnCommand } from "../../../src/core/engine/commit-turn/commit-turn.command.ts";
import type { CommitTurnPort } from "../../../src/core/engine/commit-turn/commit-turn.port.ts";
import type { ReleaseTurnCommand } from "../../../src/core/engine/release-turn/release-turn.command.ts";
import type { ReleaseTurnPort } from "../../../src/core/engine/release-turn/release-turn.port.ts";
import { ReleaseTurnUseCase } from "../../../src/core/engine/release-turn/release-turn.use-case.ts";
import type { RunToolCallCommand } from "../../../src/core/engine/run-tool-call/run-tool-call.command.ts";
import type { RunToolCallPort } from "../../../src/core/engine/run-tool-call/run-tool-call.port.ts";
import { CodeRunner } from "../../../src/core/engine/runners/code.runner.ts";
import type { ThreadContext } from "../../../src/core/gate/domain/model/gate-input.ts";
import type { Message } from "../../../src/core/message/domain/model/message.ts";
import type { GetThreadContextPort } from "../../../src/core/message/ports/in/get-thread-context.port.ts";
import type { GetThreadContextQuery } from "../../../src/core/message/queries/get-thread-context/get-thread-context.query.ts";
import type { TurnResult } from "../../../src/core/turn/domain/model/turn.ts";
import { systemClock } from "../../clock.ts";
import { enqueue } from "../../support/messages.ts";

class FakeCommitTurn implements CommitTurnPort {
  readonly commands: CommitTurnCommand[] = [];
  failure: Error | undefined;
  execute(command: CommitTurnCommand): Message[] {
    this.commands.push(command);
    if (this.failure) throw this.failure;
    return [];
  }
}

/** Holds the call for the commit, as the real use case does. */
class FakeRunToolCall implements RunToolCallPort {
  readonly names: string[] = [];
  onRun: () => void = () => {};
  async execute({ call, effects }: RunToolCallCommand): Promise<string> {
    this.names.push(call.name);
    effects.toolCalls.push(call);
    this.onRun();
    return `result of ${call.name}`;
  }
}

class FakeThreadContext implements GetThreadContextPort {
  execute({ message }: GetThreadContextQuery): ThreadContext {
    const { thread: id, hops } = message;
    return { id, hops, turns: 0, tainted: false };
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

const newFakes = (root: string) => {
  const store = new SqliteDatabase(join(root, "agents.db"));
  return {
    root,
    store,
    commitTurn: new FakeCommitTurn(),
    releaseTurn: new RecordingReleaseTurn(store),
    runToolCall: new FakeRunToolCall(),
    getThreadContext: new FakeThreadContext(),
  };
};
type Fakes = ReturnType<typeof newFakes>;

/** The only place that builds the runner. */
const codeRunner = (fakes: Fakes) =>
  new CodeRunner(
    fakes.store,
    fakes.getThreadContext,
    fakes.runToolCall,
    fakes.commitTurn,
    fakes.releaseTurn,
    systemIds,
    systemClock,
  );

describe("CodeRunner", () => {
  let root: string;
  let fakes: Fakes;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "code-runner-test-"));
    fakes = newFakes(root);
  });

  afterEach(() => {
    fakes.store.close();
    rmSync(root, { recursive: true, force: true });
  });

  /** A claimed message for an agent whose `run(turn)` has the body `body`. */
  const start = (body: string, signal?: AbortSignal) => {
    const dir = join(root, "agents", "bot");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "agent.md"),
      "---\nrunner: code\ncan_message: []\n---\nA bot.\n",
    );
    writeFileSync(
      join(dir, "agent.ts"),
      `export default { run: async (turn) => {\n${body}\n} };\n`,
    );
    enqueue(fakes.store, {
      thread: "t1",
      from: "human",
      to: "bot",
      kind: "tell",
      body: "go",
      hops: 0,
    });
    const message = fakes.store.claimNext("bot");
    if (!message) throw new Error("nothing to claim");
    const agent = new FsAgentFolderReader({
      dir,
      memoryRoot: join(root, "data", "memory"),
    });
    return {
      message,
      deliver: () => codeRunner(fakes).deliver(message, agent, signal),
    };
  };

  it("commits the returned text with the tool call and no metrics", async () => {
    const { deliver } = start(
      'return "got " + (await turn.tool("look", { at: 1 }));',
    );

    const result = await deliver();

    const output = "got result of look";
    expect(result).toEqual({ status: "done", output });
    expect(fakes.runToolCall.names).toEqual(["look"]);
    expect(fakes.commitTurn.commands).toHaveLength(1);
    const turn = fakes.commitTurn.commands[0]?.turn;
    expect(turn).toMatchObject({
      output,
      toolCalls: [{ name: "look", args: { at: 1 } }],
    });
    expect(turn).not.toHaveProperty("metrics");
  });

  it("releases an aborted turn and runs no tool after the abort", async () => {
    const abort = new AbortController();
    fakes.runToolCall.onRun = () => abort.abort(new Error("stop"));
    const { deliver } = start(
      'await turn.tool("look", {});\nawait turn.tool("late", {}).catch(() => {});\nreturn "ok";',
      abort.signal,
    );

    const result = await deliver();

    expect(result).toEqual({ status: "released", error: "stop" });
    expect(fakes.runToolCall.names).toEqual(["look"]);
    expect(fakes.commitTurn.commands).toEqual([]);
    expect(fakes.releaseTurn.errors).toEqual(["stop"]);
  });

  it("releases the message with the error the commit throws", async () => {
    fakes.commitTurn.failure = new Error("commit broke");
    const { deliver } = start('return "ok";');

    const result = await deliver();

    expect(result).toEqual({ status: "released", error: "commit broke" });
    expect(fakes.releaseTurn.errors).toEqual(["commit broke"]);
  });

  it("releases the message when run returns no text", async () => {
    const { deliver } = start("return 42;");

    const result = await deliver();

    const error = "agents/bot/agent.ts: run must return text";
    expect(result).toEqual({ status: "released", error });
    expect(fakes.commitTurn.commands).toEqual([]);
  });

  it("reports cancelled when the message is cancelled during a run that throws", async () => {
    fakes.runToolCall.onRun = () => fakes.store.cancelThread("t1", "cancelled");
    const { deliver } = start(
      'await turn.tool("look", {});\nthrow new Error("boom");',
    );

    const result = await deliver();

    expect(result).toMatchObject({ status: "cancelled" });
    expect(fakes.releaseTurn.errors).toEqual(["boom"]);
    expect(fakes.commitTurn.commands).toEqual([]);
  });
});
