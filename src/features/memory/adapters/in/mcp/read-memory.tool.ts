import { defaultMemoryRoot } from "../../../../../adapters/out/definitions/memory-root.ts";
import { RefusedError } from "../../../../../core/shared/refused.error.ts";
import type { ExternalTool } from "../../../../types.ts";
import { FindNoteQuery } from "../../../queries/find-note/find-note.query.ts";
import { AGENT, DATA, NOTE_ID, str } from "./memory.args.ts";
import { noteResponse } from "./note.response.ts";

export const readMemoryTool: ExternalTool = {
  name: "read_memory",
  description: `Reads one note by id, with its topic's description. Read only. ${DATA}`,
  inputSchema: {
    type: "object",
    properties: { agent: AGENT, note_id: NOTE_ID },
    required: ["agent", "note_id"],
  },
  call: async (deps, _caller, args) => {
    const agent = str(args, "agent");
    const found = deps.features.memory.findNote.execute(
      new FindNoteQuery(
        deps.memoryRoot ?? defaultMemoryRoot(),
        agent,
        str(args, "note_id"),
      ),
    );
    if (!found) {
      throw new RefusedError(
        `note ${args.note_id} not found in the memory of ${agent}`,
        "not_found",
      );
    }
    return {
      ...noteResponse(found.note),
      description: found.topic.description,
    };
  },
};
