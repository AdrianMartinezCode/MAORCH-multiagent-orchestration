import type {
  Attempt,
  ModelEvent,
  Served,
  Usage,
} from "../../model/domain/model/model-call.ts";
import type { ToolCall } from "../../turn/domain/model/tool-call.ts";

/** One model call's answer, gathered from its stream of events. */
export type Reply = {
  text: string;
  calls: ToolCall[];
  usage?: Usage;
  route?: Extract<ModelEvent, { type: "route" }>;
  served?: Served;
  attempts?: Attempt[];
  costUsd?: number;
};

export async function collectReply(
  events: AsyncIterable<ModelEvent>,
): Promise<Reply> {
  const texts: string[] = [];
  const reply: Reply = { text: "", calls: [] };
  for await (const e of events) {
    if (e.type === "text") texts.push(e.text);
    if (e.type === "tool_call") reply.calls.push(e.call);
    if (e.type === "route") reply.route = e;
    if (e.type === "done") {
      if (e.usage) reply.usage = e.usage;
      if (e.served) reply.served = e.served;
      if (e.attempts) reply.attempts = e.attempts;
      if (e.costUsd !== undefined) reply.costUsd = e.costUsd;
    }
  }
  reply.text = texts.join("\n");
  return reply;
}
