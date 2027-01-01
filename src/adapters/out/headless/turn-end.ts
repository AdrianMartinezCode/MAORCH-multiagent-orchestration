// The writes that end a headless turn, each waiting out a busy database.

import { CommitTurnCommand } from "../../../core/engine/commit-turn/commit-turn.command.ts";
import type { CommitTurnPort } from "../../../core/engine/commit-turn/commit-turn.port.ts";
import { FailTurnCommand } from "../../../core/engine/fail-turn/fail-turn.command.ts";
import type { FailTurnPort } from "../../../core/engine/fail-turn/fail-turn.port.ts";
import type { OpenTurn } from "../../../core/engine/open-turn.ts";
import { ReleaseTurnCommand } from "../../../core/engine/release-turn/release-turn.command.ts";
import type { ReleaseTurnPort } from "../../../core/engine/release-turn/release-turn.port.ts";
import { whenFree } from "../../../core/engine/when-free.ts";
import type { Clock } from "../../../core/shared/clock.ts";
import type { TurnResult } from "../../../core/turn/domain/model/turn.ts";
import type { TurnMetrics } from "../../../core/turn/domain/model/turn-metrics.ts";
import type { SessionRepository } from "../../../core/turn/ports/out/session.repository.ts";

/** Commits what an open turn held, with how its run ended. */
export async function commitOpenTurn(
  commitTurn: CommitTurnPort,
  clock: Clock,
  turn: OpenTurn,
  end: {
    agent: string;
    output: string;
    metrics: TurnMetrics;
    /** Of the run's cost, what failed runs already charged. */
    chargedUsd?: number;
  },
): Promise<void> {
  const commit = {
    trigger: turn.message,
    toolCalls: turn.toolCalls,
    outgoing: turn.outgoing,
    questions: turn.questions,
    taskOps: turn.taskOps,
    steps: turn.steps,
    ...end,
  };
  await whenFree(clock, "commit turn", () =>
    commitTurn.execute(new CommitTurnCommand(commit)),
  );
}

/** Back to the queue, or left cancelled if the human cancelled it (ADR 0058). */
export function releaseOpenTurn(
  releaseTurn: ReleaseTurnPort,
  clock: Clock,
  ...command: ConstructorParameters<typeof ReleaseTurnCommand>
): Promise<TurnResult> {
  return whenFree(clock, "release turn", () =>
    releaseTurn.execute(new ReleaseTurnCommand(...command)),
  );
}

/** Failed for good, as a retry would meet the same, or left cancelled. */
export function failOpenTurn(
  failTurn: FailTurnPort,
  clock: Clock,
  ...command: ConstructorParameters<typeof FailTurnCommand>
): Promise<TurnResult> {
  return whenFree(clock, "fail turn", () =>
    failTurn.execute(new FailTurnCommand(...command)),
  );
}

export async function clearSession(
  sessions: Pick<SessionRepository, "clear">,
  clock: Clock,
  agentId: string,
  thread: string,
): Promise<void> {
  await whenFree(clock, "clear session", () => sessions.clear(agentId, thread));
}
