// The note reviewer on the `claude` CLI (ADR 0184): one print-mode call per
// note, as the rated agent, with no tools, no settings, no MCP and no session
// kept, run in an empty directory, under a budget and a timeout. It never
// throws: a call that did not work is the verdict `failed`.

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildReviewPrompt,
  type NoteReview,
  type NoteReviewInput,
  parseReview,
  REVIEW_RUBRIC,
} from "../../../domain/model/note-review.ts";
import type { NoteReviewerGateway } from "../../../ports/out/note-reviewer.gateway.ts";
import {
  execRunner,
  type Runner,
  readerEnv,
} from "./claude-reaction-reader.gateway.ts";

export const REVIEW_TIMEOUT_MS = 45_000;
export const REVIEW_MODEL = "sonnet";
export const REVIEW_BUDGET_USD = 0.1;

/** The arguments of the call: nothing the CLI could load or run is left on. */
function reviewerArgs(input: NoteReviewInput): string[] {
  return [
    "-p",
    buildReviewPrompt(input),
    "--model",
    REVIEW_MODEL,
    "--effort",
    "low",
    "--max-budget-usd",
    String(REVIEW_BUDGET_USD),
    "--tools",
    "",
    "--system-prompt",
    // The rubric goes last, so it has the last word over the agent's prompt.
    `${input.systemPrompt}\n\n${REVIEW_RUBRIC}`,
    "--setting-sources",
    "",
    "--strict-mcp-config",
    "--no-session-persistence",
    "--output-format",
    "json",
  ];
}

const failed = (reason: string, costUsd: number | null = null): NoteReview => ({
  verdict: "failed",
  reason,
  model: REVIEW_MODEL,
  costUsd,
});

/** The CLI's JSON envelope as a review. */
function reviewOf(stdout: string): NoteReview {
  const envelope: unknown = JSON.parse(stdout);
  if (typeof envelope !== "object" || envelope === null)
    return failed("the review call gave no answer");
  const {
    result,
    is_error: isError,
    total_cost_usd: cost,
  } = envelope as Record<string, unknown>;
  const costUsd = typeof cost === "number" ? cost : null;
  if (isError === true || typeof result !== "string")
    return failed("the review call gave no answer", costUsd);
  return { ...parseReview(result), model: REVIEW_MODEL, costUsd };
}

export class ClaudeNoteReviewerGateway implements NoteReviewerGateway {
  constructor(
    private readonly run: Runner = execRunner,
    private readonly env: NodeJS.ProcessEnv = process.env,
  ) {}

  async review(input: NoteReviewInput): Promise<NoteReview> {
    let cwd: string | undefined;
    try {
      cwd = await mkdtemp(join(tmpdir(), "agentbus-reviewer-"));
      const { stdout } = await this.run("claude", reviewerArgs(input), {
        cwd,
        env: readerEnv(this.env),
        timeout: REVIEW_TIMEOUT_MS,
      });
      return reviewOf(stdout);
    } catch (e) {
      // Never the error's message: it holds the command line, prompt and all.
      return failed(
        (e as { killed?: boolean }).killed
          ? "the review timed out"
          : "the review call failed",
      );
    } finally {
      if (cwd) await rm(cwd, { recursive: true, force: true }).catch(() => {});
    }
  }
}
