import type { LoadedAgent } from "../agent/domain/model/agent-code.ts";
import { turnInfo } from "../agent/domain/model/agent-code.ts";
import type { AgentFolderReader } from "../agent/ports/out/agent-folder.reader.ts";
import type { Message } from "../message/domain/model/message.ts";
import type { TurnResult } from "../turn/domain/model/turn.ts";

/**
 * The agent's `afterTurn` hook (ADR 0084): it observes the result and cannot
 * change it. A throw is printed and ignored; without a loadable agent.ts it
 * does not run (the turn already reported why).
 */
export async function afterTurn(
  agent: AgentFolderReader,
  message: Message,
  result: TurnResult,
): Promise<void> {
  let loaded: LoadedAgent;
  try {
    loaded = await agent.loadWithCode();
  } catch {
    return;
  }
  const hook = loaded.code.afterTurn;
  if (!hook) return;
  const { status, output, error } = result;
  try {
    await hook(
      {
        status,
        ...(output !== undefined && { output }),
        ...(error !== undefined && { error }),
      },
      turnInfo(loaded.spec, message),
    );
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    process.stderr.write(`afterTurn: agents/${agent.id}: ${why}\n`);
  }
}
