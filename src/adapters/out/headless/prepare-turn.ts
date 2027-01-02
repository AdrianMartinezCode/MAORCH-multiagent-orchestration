// What a headless runner reads before a turn starts: the agent's spec, what its
// code adds to the prompt and the folder it runs in.

import { contextText } from "../../../core/agent/domain/model/agent-code.ts";
import type {
  AgentSpec,
  Effort,
} from "../../../core/agent/domain/model/agent-spec.ts";
import type { AgentFolderReader } from "../../../core/agent/ports/out/agent-folder.reader.ts";
import type { Message } from "../../../core/message/domain/model/message.ts";
import type { TaskRepository } from "../../../core/task/ports/out/task.repository.ts";
import { withTurnBlocks, withTurnContext } from "../../../features/context.ts";
import type { TurnBlocks } from "../../../features/types.ts";
import { turnWorkdir } from "./workdir.ts";

/** What a turn is run with, read when it starts. */
export type Prepared = {
  spec: AgentSpec;
  context: Awaited<ReturnType<typeof contextText>>;
  workdir: string;
};

export async function prepareTurn(
  message: Message,
  agent: AgentFolderReader,
  /** Whole, since the features' context of a turn reads it (ADR 0132). */
  tasks: TaskRepository,
  worktreesDir: string,
  /** The thread's task's effort, in place of the agent's. */
  taskEffort?: Effort,
  turnBlocks?: TurnBlocks,
): Promise<Prepared> {
  // agent.ts too: its context hook (ADR 0084); a broken one fails the turn.
  const loaded = await agent.loadWithCode();
  // The features' context for this turn, such as its project notes (ADR 0132).
  const spec = withTurnContext(
    { ...loaded.spec, ...(taskEffort && { effort: taskEffort }) },
    tasks,
    message.thread,
    agent.memoryRoot,
    agent.pluginAgentsOf,
  );
  const own = await contextText(loaded.code, spec, message);
  // Per thread for instantiated agents (ADR 0051) and tasks naming a repo (ADR 0073).
  const workdir = turnWorkdir(tasks, spec, message.thread, worktreesDir);
  return {
    ...withTurnBlocks(spec, own, turnBlocks, message.thread, agent.memoryRoot),
    workdir,
  };
}
