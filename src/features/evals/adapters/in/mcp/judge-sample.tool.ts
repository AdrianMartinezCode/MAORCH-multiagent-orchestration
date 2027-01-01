// `judge_sample` of an outside session: needs the grant of `run_eval`.
import type { ExternalTool } from "../../../../types.ts";
import { JudgeSampleCommand } from "../../../commands/judge-sample/judge-sample.command.ts";
import {
  SAMPLE_CAP_USD,
  SAMPLE_MAX_ITEMS,
} from "../../../domain/model/judge-sample.ts";
import { bad } from "./external-args.ts";
import { mayRun, requireGrant } from "./run-eval.tool.ts";

export const JUDGE_SAMPLE: ExternalTool = {
  name: "judge_sample",
  description: `Judges the week's sample of real tasks (every rated task and up to 5 unrated ones per agent, by each rubric of the agent's eval profile) and returns at once; the judging goes on in the background and costs money (at most $${SAMPLE_CAP_USD} a call). It makes at most ${SAMPLE_MAX_ITEMS} new judge tasks a call. For the rest, call again once this call's verdicts have landed: a call made while one is still judging judges the same items twice. The verdicts land beside the labels: read them with the label queue and the calibration. Works only if the human granted this to you (pnpm cli external grant <name>).`,
  inputSchema: {
    type: "object",
    properties: {
      target: {
        type: "string",
        description: "An agent id or team:<id>; all targets when absent",
      },
      since: {
        type: "string",
        description:
          "ISO date (YYYY-MM-DD) to sample from; a week back by default",
      },
    },
  },
  offered: mayRun,
  async call(deps, caller, args) {
    requireGrant(deps, caller, "judging");
    const { target, since } = args;
    if (target !== undefined && typeof target !== "string") {
      bad("target must be a string");
    }
    let sinceIso: string | undefined;
    if (since !== undefined) {
      if (
        typeof since !== "string" ||
        !/^\d{4}-\d{2}-\d{2}/.test(since) ||
        Number.isNaN(Date.parse(since))
      ) {
        bad("since must be an ISO date like 2026-12-01");
      }
      sinceIso = new Date(Date.parse(since as string)).toISOString();
    }
    // A sample is many judge tasks one after the other: it goes on after the answer.
    void deps.features.evals.judging.judgeSample
      .execute(
        new JudgeSampleCommand(target as string | undefined, sinceIso),
      )
      .catch(() => undefined);
    return {
      status: "running",
      next: "the verdicts are rows of eval_results; read them with the label queue and the calibration",
    };
  },
};
