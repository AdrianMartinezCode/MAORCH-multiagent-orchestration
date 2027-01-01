// The runners that start a headless process or an Agent SDK run.

import {
  AntigravityRunner,
  type AntigravitySettings,
} from "../adapters/out/antigravity/antigravity.runner.ts";
import {
  ClaudeCliRunner,
  type ClaudeCliSettings,
} from "../adapters/out/claude/claude-cli.runner.ts";
import {
  ClaudeSdkRunner,
  type ClaudeSdkSettings,
} from "../adapters/out/claude/claude-sdk.runner.ts";
import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { AgentRunner } from "../core/engine/agent.runner.ts";
import type { CommitTurnPort } from "../core/engine/commit-turn/commit-turn.port.ts";
import type { DecideToolUsePort } from "../core/engine/decide-tool-use/decide-tool-use.port.ts";
import type { FailTurnPort } from "../core/engine/fail-turn/fail-turn.port.ts";
import { FailTurnUseCase } from "../core/engine/fail-turn/fail-turn.use-case.ts";
import type { OpenTurnRegistry } from "../core/engine/open-turn.registry.ts";
import type { ReleaseTurnPort } from "../core/engine/release-turn/release-turn.port.ts";
import type { MessageQueue } from "../core/message/ports/out/message.queue.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { ChargeTaskPort } from "../core/task/ports/in/charge-task.port.ts";
import type { TaskRepository } from "../core/task/ports/out/task.repository.ts";
import type { SessionRepository } from "../core/turn/ports/out/session.repository.ts";

export type HeadlessRunnerModuleDeps = {
  store: ConstructorParameters<typeof SqliteUnitOfWork>[0] &
    Pick<MessageQueue, "fail" | "get"> & {
      tasks: TaskRepository;
      sessions: SessionRepository;
    };
  tasks: { commitTurn: CommitTurnPort; releaseTurn: ReleaseTurnPort };
  turns: OpenTurnRegistry;
  clock: Clock;
  events?: EventPublisher;
};

/** What the Claude runners also need: a failed run charges its task. */
export type ClaudeRunnerModuleDeps = HeadlessRunnerModuleDeps & {
  tasks: { chargeTask: ChargeTaskPort };
};

/** For each runner's module, so a test can build one alone. */
const failTurn = (d: HeadlessRunnerModuleDeps): FailTurnPort =>
  new FailTurnUseCase(new SqliteUnitOfWork(d.store), d.store);

/** The three runners, for the server; a test builds the one it needs. */
export function headlessRunnersModule(
  d: ClaudeRunnerModuleDeps & { decideToolUse: DecideToolUsePort },
  settings: {
    claudeCli: ClaudeCliSettings;
    claudeSdk: ClaudeSdkSettings;
    antigravity: AntigravitySettings;
  },
): Record<"claude-cli" | "claude-sdk" | "antigravity-cli", AgentRunner> {
  return {
    ...claudeCliRunnerModule(d, settings.claudeCli),
    ...claudeSdkRunnerModule(d, settings.claudeSdk),
    ...antigravityRunnerModule(d, settings.antigravity),
  };
}

/** The runner of `runner: claude-cli` agents. */
export function claudeCliRunnerModule(
  d: ClaudeRunnerModuleDeps,
  settings: ClaudeCliSettings,
): { "claude-cli": AgentRunner } {
  return {
    "claude-cli": new ClaudeCliRunner(
      settings,
      d.store.tasks,
      d.store.sessions,
      new SqliteUnitOfWork(d.store),
      d.turns,
      d.tasks.commitTurn,
      d.tasks.releaseTurn,
      failTurn(d),
      d.tasks.chargeTask,
      d.clock,
      d.events,
    ),
  };
}

/** The runner of `runner: claude-sdk` agents. */
export function claudeSdkRunnerModule(
  d: ClaudeRunnerModuleDeps & { decideToolUse: DecideToolUsePort },
  settings: ClaudeSdkSettings,
): { "claude-sdk": AgentRunner } {
  return {
    "claude-sdk": new ClaudeSdkRunner(
      settings,
      d.store.tasks,
      d.store.sessions,
      new SqliteUnitOfWork(d.store),
      d.turns,
      d.decideToolUse,
      d.tasks.commitTurn,
      d.tasks.releaseTurn,
      failTurn(d),
      d.tasks.chargeTask,
      d.clock,
      d.events,
    ),
  };
}

/** The runner of `runner: antigravity-cli` agents. */
export function antigravityRunnerModule(
  d: HeadlessRunnerModuleDeps,
  settings: AntigravitySettings,
): { "antigravity-cli": AgentRunner } {
  return {
    "antigravity-cli": new AntigravityRunner(
      settings,
      d.store.tasks,
      d.store.sessions,
      d.turns,
      d.tasks.commitTurn,
      d.tasks.releaseTurn,
      failTurn(d),
      d.clock,
      d.events,
    ),
  };
}
