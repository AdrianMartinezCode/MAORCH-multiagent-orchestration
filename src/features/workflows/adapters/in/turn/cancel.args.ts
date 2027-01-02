// `cancel`: a run of the caller's task or of a task below it; any other does
// not exist for it.

import { CancelRunCommand } from "../../../commands/cancel-run/cancel-run.command.ts";
import { writerOf } from "./actor.args.ts";
import { DECIDE } from "./decide.args.ts";
import type { Verb } from "./verb.args.ts";

export const CANCEL: Verb = {
  name: "cancel",
  fields: {
    // Said once, by `decide`.
    run: DECIDE.fields.run as Verb["fields"][string],
    reason: {
      type: "text",
      description: "cancel, revise: why",
      required: true,
    },
  },
  run({ run, reason }, ctx) {
    const { actor, task } = writerOf(ctx, "cancel");
    const canceled = ctx.features.runs.cancel.execute(
      new CancelRunCommand(
        run as string,
        actor.agent,
        task as string,
        reason,
        true,
      ),
    );
    return canceled
      ? `The run \`${run}\` is canceled, with its tasks.`
      : `The run \`${run}\` is over already: nothing was canceled.`;
  },
};
