import type { AgentFolderReader } from "../agent/ports/out/agent-folder.reader.ts";
import { ReleaseTurnCommand } from "../engine/release-turn/release-turn.command.ts";
import { whenFree } from "../engine/when-free.ts";
import type { Message } from "../message/domain/model/message.ts";
import type { TurnResult } from "../turn/domain/model/turn.ts";
import type { AgentRunner } from "../turn/ports/out/agent.runner.ts";
import { runTurn, type TurnDeps } from "./runners/native.ts";

/** Runs a `runner: native` agent's turn: our own loop over a model adapter. */
export class NativeRunner implements AgentRunner {
  constructor(private readonly deps: TurnDeps) {}

  async deliver(
    message: Message,
    agent: AgentFolderReader,
    signal?: AbortSignal,
  ): Promise<TurnResult> {
    try {
      const { output } = await runTurn(message, agent, this.deps, signal);
      return { status: "done", output };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return whenFree(this.deps.clock, "release turn", () =>
        this.deps.tasks.releaseTurn.execute(
          new ReleaseTurnCommand(message, error),
        ),
      );
    }
  }
}
