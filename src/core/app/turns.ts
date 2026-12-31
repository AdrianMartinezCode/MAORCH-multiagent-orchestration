import type { AgentFolderReader } from "../agent/ports/out/agent-folder.reader.ts";
import type { Message } from "../message/domain/model/message.ts";
import type { NewQuestion } from "../question/domain/model/question.ts";
import type { IdGenerator } from "../shared/id.generator.ts";
import type { TaskChange } from "../task/domain/model/task-change.ts";
import type { ToolCall } from "../turn/domain/model/tool-call.ts";
import type { TurnStep } from "../turn/domain/model/turn-step.ts";
import type { Outgoing } from "./act.ts";

/** Marks a subagent parent not yet known by tool call id: `task:<task id>`. */
export const TASK_PREFIX = "task:";

/** One call `/gate/antigravity` answered. */
export type HookCall = {
  /** agy's tool name, as a stream step's `tool_name`; empty when unreadable. */
  tool: string;
  /** Its key argument (`keyArgument`): command, path or `server/tool`. */
  key: string;
  decision: "allow" | "deny";
};

/** A Claude Code turn in progress, as `/gate` and `/mcp` see it (ADR 0021). */
export type OpenTurn = {
  token: string;
  agent: AgentFolderReader;
  message: Message;
  /** The worktree the turn runs in; edits must stay inside it. */
  workdir: string;
  /** Allowed agentbus sends, held until the runner commits the turn. */
  outgoing: Outgoing[];
  /** Questions to the human, held like `outgoing` (ADR 0055). */
  questions: NewQuestion[];
  /** Task changes, held like `outgoing` (ADR 0065). */
  taskOps: TaskChange[];
  /** agentbus calls made this turn, saved with the turn record. */
  toolCalls: ToolCall[];
  /** Model replies and tool calls, stored if the turn commits (ADR 0045). */
  steps: TurnStep[];
  /** Subagent task id → the id of the tool call that started it (ADR 0048). */
  tasks: Map<string, string>;
  /** Every agy hook call and its decision, in order, for the runner's check. */
  hookCalls: HookCall[];
};

/**
 * Live per-turn tokens. A token names one agent and one message and dies with the
 * turn, so a Claude Code process can only act as its own agent, and only while
 * its turn runs.
 */
export class TurnRegistry {
  private readonly turns = new Map<string, OpenTurn>();

  constructor(private readonly ids: IdGenerator) {}

  open(turn: Pick<OpenTurn, "agent" | "message" | "workdir">): OpenTurn {
    const open = {
      ...turn,
      token: this.ids.token(),
      outgoing: [],
      questions: [],
      taskOps: [],
      toolCalls: [],
      steps: [],
      tasks: new Map<string, string>(),
      hookCalls: [],
    };
    this.turns.set(open.token, open);
    return open;
  }

  /** The open turn for `token`, compared in constant time. */
  get(token: string | undefined): OpenTurn | undefined {
    if (token === undefined) return undefined;
    for (const [key, turn] of this.turns) {
      if (this.ids.sameToken(token, key)) return turn;
    }
    return undefined;
  }

  /** Drops the turn and anything it still holds; its token stops working. */
  close(token: string): void {
    this.turns.delete(token);
  }

  get size(): number {
    return this.turns.size;
  }
}
