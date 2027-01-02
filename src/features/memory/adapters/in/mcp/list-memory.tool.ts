import { defaultMemoryRoot } from "../../../../../adapters/out/definitions/memory-root.ts";
import type { ExternalTool } from "../../../../types.ts";
import { ListNotesQuery } from "../../../queries/list-notes/list-notes.query.ts";
import { AGENT, bad, DATA, optional, str } from "./memory.args.ts";
import { noteResponse } from "./note.response.ts";

export const listMemoryTool: ExternalTool = {
  name: "list_memory",
  description: `Lists an agent's memory notes: role notes and per-project notes, each with an id, its topic, where it came from (origin_task, created), the topic's last change and whether a change is pending. Read only. ${DATA}`,
  inputSchema: {
    type: "object",
    properties: {
      agent: AGENT,
      scope: {
        type: "string",
        enum: ["role", "project"],
        description: "Only role notes or only project notes",
      },
      project: { type: "string", description: "A project key from a listing" },
      topic: { type: "string", description: "Only this topic" },
    },
    required: ["agent"],
  },
  call: async (deps, _caller, args) => {
    const scope = optional(args, "scope");
    if (scope !== undefined && scope !== "role" && scope !== "project") {
      bad("scope must be role or project");
    }
    const project = optional(args, "project");
    const topic = optional(args, "topic");
    const found = deps.features.memory.listNotes.execute(
      new ListNotesQuery(
        deps.memoryRoot ?? defaultMemoryRoot(),
        str(args, "agent"),
        {
          ...(scope !== undefined && { scope: scope as "role" | "project" }),
          ...(project !== undefined && { project }),
          ...(topic !== undefined && { topic }),
        },
      ),
    );
    return { notes: found.map((f) => noteResponse(f.note)) };
  },
};
