// remember, recall and forget (ADR 0125), the tools of a turn. Writes happen
// outside the commit; a replayed turn finds the same text and adds nothing
// (ADR 0014). A refusal is the text `error: ...`.
import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import { DomainError } from "../../../../../core/shared/domain.error.ts";
import type { ToolSpec } from "../../../../../core/turn/domain/model/tool-call.ts";
import type { FeatureAction, FeatureTool } from "../../../../types.ts";
import { ForgetNoteCommand } from "../../../commands/forget-note/forget-note.command.ts";
import { RememberNoteCommand } from "../../../commands/remember-note/remember-note.command.ts";
import type { MemoryTurn } from "../../../domain/model/memory-turn.ts";
import { type MemoryScope, noteText } from "../../../domain/model/topic.ts";
import { RecallPersonalNoteQuery } from "../../../queries/recall-personal-note/recall-personal-note.query.ts";
import { RecallTopicQuery } from "../../../queries/recall-topic/recall-topic.query.ts";

export type RememberAction = {
  kind: "remember";
  note: string;
  scope: MemoryScope;
  topic: string;
  description?: string;
  always?: boolean;
};
export type RecallAction = {
  kind: "recall";
  scope: MemoryScope;
  topic: string;
};
export type ForgetAction = {
  kind: "forget";
  scope: MemoryScope;
  topic: string;
  note: string;
};
/** Reads one of the human's Claude Code notes for the turn's project (ADR 0151). */
export type RecallClaudeAction = {
  kind: "recall";
  scope: "claude";
  topic: string;
};
/** What remember, recall and forget ask for. */
export type MemoryAction =
  | RememberAction
  | RecallAction
  | RecallClaudeAction
  | ForgetAction;

const scope = {
  type: "string",
  enum: ["role", "project"],
  description:
    "role: true in any project; project: only for the repo this turn works on",
};
const recallScope = {
  type: "string",
  enum: ["role", "project", "claude"],
  description:
    "role: true in any project; project: only for the repo this turn works on; claude: the human's Claude Code notes for this repo (read-only, only if your memory block lists them), topic is the note's file name",
};
const topic = {
  type: "string",
  description: "Topic name: lowercase words joined by '-', such as testing",
};

const SPECS: ToolSpec[] = [
  {
    name: "remember",
    description:
      "Save one short note to a topic of your memory. Check the topics in your memory block first; a new topic needs a description.",
    parameters: {
      type: "object",
      properties: {
        note: { type: "string", description: "One short sentence" },
        scope,
        topic,
        description: {
          type: "string",
          description:
            "One line on what the topic is about; needed for a new topic, updates an existing one",
        },
        always: {
          type: "boolean",
          description:
            "Show the topic's notes on every turn instead of only its name",
        },
      },
      required: ["note", "scope", "topic"],
    },
  },
  {
    name: "recall",
    description: "Read the notes of one topic listed in your memory block.",
    parameters: {
      type: "object",
      properties: { scope: recallScope, topic },
      required: ["scope", "topic"],
    },
  },
  {
    name: "forget",
    description:
      "Remove the one note of a topic that contains the given text, such as a wrong or stale note. A note whose whole text is the given text wins.",
    parameters: {
      type: "object",
      properties: {
        scope,
        topic,
        note: {
          type: "string",
          description: "Text of the note to remove (part of it is enough)",
        },
      },
      required: ["scope", "topic", "note"],
    },
  },
];

const asFeature = (action: MemoryAction) => action as unknown as FeatureAction;
const asMemory = (action: FeatureAction) => action as unknown as MemoryAction;

function reply(action: MemoryAction, ctx: ChainContext): string {
  const { memory } = ctx.features;
  const turn: MemoryTurn = {
    agent: ctx.spec,
    thread: ctx.trigger.thread,
    memoryRoot: ctx.agent.memoryRoot,
  };
  if (action.scope === "claude") {
    const note = memory.recallPersonalNote.execute(
      new RecallPersonalNoteQuery(turn, action.topic),
    );
    return [
      `claude note ${note.file}${note.type ? ` (${note.type})` : ""}: ${note.description}`,
      "",
      note.body,
    ].join("\n");
  }
  const { scope, topic } = action;
  if (action.kind === "recall") {
    const found = memory.recallTopic.execute(
      new RecallTopicQuery(turn, scope, topic),
    );
    return [
      `${scope} topic ${found.name}: ${found.description}`,
      ...found.notes.map((n) => `- ${noteText(n)}`),
    ].join("\n");
  }
  if (action.kind === "forget") {
    const { notes } = memory.forgetNote.execute(
      new ForgetNoteCommand(turn, scope, topic, action.note),
    );
    return `removed from ${scope} memory, topic ${topic} (${notes} notes left)`;
  }
  const { added, notes } = memory.rememberNote.execute(
    new RememberNoteCommand(turn, scope, topic, action.note, {
      ...(action.description !== undefined && {
        description: action.description,
      }),
      ...(action.always !== undefined && { always: action.always }),
      tag: ctx.trigger.id,
    }),
  );
  return added
    ? `saved to ${scope} memory, topic ${topic} (${notes} notes)`
    : "already saved";
}

/** The tools as the registry lists them: every agent with memory has them. */
export const MEMORY_TOOLS: FeatureTool[] = SPECS.map((t) => ({
  name: t.name,
  kind: t.name,
  memory: true,
  description: t.description,
  inputSchema: t.parameters as Record<string, unknown>,
  toAction(call) {
    const made = toMemoryAction(call.name as MemoryAction["kind"], call.args);
    return "error" in made ? made : { action: asFeature(made.action) };
  },
  // `[remember | recall | forget, Scope]`: the gate sees the scope.
  term: (action) => {
    const a = asMemory(action);
    return [a.kind, a.scope];
  },
  execute: (action, ctx) => {
    try {
      return reply(asMemory(action), ctx);
    } catch (e) {
      if (e instanceof DomainError) return `error: ${e.message}`;
      throw e;
    }
  },
}));

const nonEmpty = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";

/** Parses a remember, recall or forget call. */
export function toMemoryAction(
  name: "remember" | "recall" | "forget",
  args: Record<string, unknown>,
): { action: MemoryAction } | { error: string } {
  const { note, scope: s, topic: t, description, always } = args;
  if (s === "claude" && name !== "recall") {
    return { error: "the claude scope is read-only" };
  }
  if (name === "recall" && s === "claude") {
    if (!nonEmpty(t)) return { error: "recall needs a non-empty 'topic'" };
    return { action: { kind: "recall", scope: "claude", topic: t.trim() } };
  }
  if (s !== "role" && s !== "project") {
    return {
      error: `${name} needs 'scope': role or project${name === "recall" ? " or claude" : ""}`,
    };
  }
  if (!nonEmpty(t)) return { error: `${name} needs a non-empty 'topic'` };
  const base = { scope: s as MemoryScope, topic: t.trim() };
  if (name === "recall") return { action: { kind: "recall", ...base } };
  if (!nonEmpty(note)) return { error: `${name} needs a non-empty 'note'` };
  if (name === "forget") return { action: { kind: "forget", ...base, note } };
  if (description !== undefined && !nonEmpty(description)) {
    return { error: "remember's 'description' must be a non-empty string" };
  }
  if (always !== undefined && typeof always !== "boolean") {
    return { error: "remember's 'always' must be a boolean" };
  }
  return {
    action: {
      kind: "remember",
      ...base,
      note,
      ...(description !== undefined && { description: description.trim() }),
      ...(always !== undefined && { always }),
    },
  };
}
