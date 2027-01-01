import { defaultMemoryRoot } from "../../../../../adapters/out/definitions/memory-root.ts";
import type { ExternalTool } from "../../../../types.ts";
import { ProposeNoteChangeCommand } from "../../../commands/propose-note-change/propose-note-change.command.ts";
import { AGENT, DATA, NOTE_ID, PROPOSES, str } from "./memory.args.ts";
import { proposedResponse } from "./propose-note-change.response.ts";

export const editMemoryTool: ExternalTool = {
  name: "edit_memory",
  description: `Proposes new text for one note (at most 300 characters). ${PROPOSES} Editing gives the note a new id. ${DATA}`,
  inputSchema: {
    type: "object",
    properties: {
      agent: AGENT,
      note_id: NOTE_ID,
      text: { type: "string", description: "The note's new text" },
    },
    required: ["agent", "note_id", "text"],
  },
  call: async (deps, caller, args) => {
    const agent = str(args, "agent");
    const noteId = str(args, "note_id");
    const change = deps.features.memory.proposeNoteChange.execute(
      new ProposeNoteChangeCommand(
        deps.memoryRoot ?? defaultMemoryRoot(),
        caller,
        agent,
        noteId,
        { op: "edit", text: str(args, "text") },
      ),
    );
    return proposedResponse(agent, change);
  },
};
