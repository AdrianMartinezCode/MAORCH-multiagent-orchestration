// A node that an agent does in a task of its own: its brief, and what follows
// from how the task goes (w4-engine.md, "Agent nodes").

import type { Effort } from "../../../../core/agent/domain/model/agent-spec.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { Attempt } from "./attempt.ts";
import {
  type EngineDraft,
  type EngineView,
  fresh,
  type TaskSeen,
} from "./engine-plan.ts";
import { type AgentNode, type GraphNode, OWNER } from "./graph.ts";
import type { Brief } from "./node-brief.ts";
import { nodeReminder } from "./node-reminder.ts";
import { heldMessage } from "./owner-messages.ts";
import { atCap, countExecutions, returnedExecutions } from "./run.ts";
import { failNode, finishNode } from "./run-finish.ts";
import { holdNode, releaseNode } from "./run-hold.ts";
import { acceptanceOf, inputsOf, instructionsOf } from "./run-inputs.ts";

/** Whether the engine can carry this node out today. */
export function isAgentStep(node: GraphNode): node is AgentNode {
  return node.kind === "agent" && node.agent !== OWNER && !node.forEach;
}

export function agentOf(view: EngineView, node: AgentNode): string {
  const { agent } = node;
  if (typeof agent === "string") return agent;
  if ("parameter" in agent) {
    return String(view.run.state.parameters[agent.parameter]);
  }
  return agent[0] ?? "";
}

export function effortOf(
  view: EngineView,
  { effort }: AgentNode,
): Effort | undefined {
  if (effort === undefined || typeof effort === "string") return effort;
  const value = view.run.state.parameters[effort.parameter];
  return typeof value === "string" ? (value as Effort) : undefined;
}

function sameAs(view: EngineView, node: AgentNode) {
  if (typeof node.context !== "object") return undefined;
  const { sameAs: step } = node.context;
  const task = view.attempts.findLast(
    (a) => a.node === step && a.by?.kind === "task",
  )?.by?.id;
  if (!task) return undefined;
  const last = returnedExecutions(view.run.state).findLast(
    (e) => e.node === step,
  );
  return { step, task, outputs: last?.outputs ?? {} };
}

/** What the brief of a step says, whoever does it. */
export function briefOf(
  view: EngineView,
  node: AgentNode,
  attempt: Attempt,
): Brief {
  const { state } = view.run;
  const previous = view.attempts.find(
    (a) =>
      a.node === attempt.node &&
      a.execution === attempt.execution &&
      a.try === attempt.try - 1,
  )?.error;
  const same = sameAs(view, node);
  const acceptance = acceptanceOf(state, node);
  return {
    workflow: view.workflow,
    step: node.id,
    instructions: instructionsOf(state, node),
    ...(acceptance && { acceptance }),
    inputs: inputsOf(state, node),
    documents: (state.graph.documents ?? []).filter((d) =>
      node.documents?.includes(d.name),
    ),
    round: attempt.execution,
    ...(previous !== undefined && { previousError: previous }),
    ...(same && { sameAs: same }),
    outcomes: node.outcomes,
    outputs: node.outputs ?? [],
  };
}

/** Why a running attempt has a `reason` that is no question. */
const WAITS = "waits for a person";

function ended(draft: EngineDraft, attempt: Attempt, error?: string): void {
  const { reason: _, ...rest } = attempt;
  draft.put({
    ...rest,
    state: "ended",
    ...(error !== undefined && { error }),
    endedAt: new Date(draft.view.now).toISOString(),
  });
}

/** An execution that waited for an answer goes on before it can return. */
function answered(draft: EngineDraft, attempt: Attempt): void {
  if (draft.executionOf(attempt)?.heldFor === "answer") {
    draft.move(releaseNode(draft.run, attempt.node));
  }
}

/** The step of `attempt` returned what is stored on it. */
export function finished(
  draft: EngineDraft,
  attempt: Attempt,
  task?: string,
): void {
  const { node, outcome = "", outputs = {} } = attempt;
  answered(draft, attempt);
  draft.move(finishNode(draft.run, node, outcome, outputs));
  if (draft.executionOf(attempt)?.state === "held") {
    draft.hold(attempt, { kind: "edge", on: outcome, outputs }, task);
  } else ended(draft, attempt);
  draft.startDue();
}

function failed(
  draft: EngineDraft,
  attempt: Attempt,
  error: string,
  task: string,
  mayRetry: boolean,
): void {
  const node = draft.node(attempt.node);
  const retries = isAgentStep(node) ? (node.retry ?? 1) : 0;
  answered(draft, attempt);
  if (mayRetry && attempt.try <= retries && !atCap(draft.run)) {
    ended(draft, attempt, error);
    draft.move(countExecutions(draft.run, 1));
    const { runId, execution } = attempt;
    draft.put(fresh({ runId, node: node.id, execution, try: attempt.try + 1 }));
    return;
  }
  draft.move(failNode(draft.run, attempt.node, error));
  if (draft.executionOf(attempt)?.state === "held") {
    draft.hold(
      { ...attempt, error },
      { kind: "edge", on: "error", error },
      task,
    );
  } else ended(draft, attempt, error);
  draft.startDue();
}

/** What a tainted node hands to its owner taints the owner's task. */
function taintBack(draft: EngineDraft, task: TaskSeen): void {
  if (task.tainted && !draft.view.owner?.tainted) {
    draft.send({ kind: "taint-owner" });
  }
}

function taskEnded(
  draft: EngineDraft,
  attempt: Attempt,
  id: string,
  task: TaskSeen,
): void {
  taintBack(draft, task);
  if (attempt.outcome !== undefined) finished(draft, attempt, id);
  else if (task.state === "failed") {
    const error = task.error ?? "the task failed";
    failed(draft, attempt, error, id, !task.spent);
  } else if (task.state === "canceled") {
    draft.hold(attempt, { kind: "canceled" }, id);
  } else {
    const lastWords = task.result ?? task.lastWords;
    draft.hold(attempt, { kind: "no-outcome", lastWords }, id);
  }
}

/** The task asks its owner: told once for each question. */
function asks(
  draft: EngineDraft,
  attempt: Attempt,
  id: string,
  question: string,
): void {
  if (draft.executionOf(attempt)?.state === "running") {
    draft.move(holdNode(draft.run, attempt.node, "answer"));
  }
  if (attempt.reason === question) return;
  const task = draft.view.tasks.get(id);
  if (task) taintBack(draft, task);
  const { ownerReminded: _, ...rest } = attempt;
  draft.put({ ...rest, reason: question, told: true });
  draft.tell(
    // The attempt stays `running`: the owner answers, it does not decide.
    questionMessage(draft, attempt, id, question),
  );
}

function questionMessage(
  draft: EngineDraft,
  attempt: Attempt,
  task: string,
  question: string,
): string {
  return heldMessage({
    ...draft.ref(),
    step: attempt.node,
    task,
    takeable: [],
    needs: [],
    reason: { kind: "question", question },
  });
}

/**
 * The attempt as it is once nobody waits for a person: the clock of its
 * `timeout` starts again with the answer, so `startedAt` is when it started.
 */
function resumed(draft: EngineDraft, attempt: Attempt): Attempt {
  if (attempt.reason === undefined) return attempt;
  const { reason: _, ownerReminded, ...rest } = attempt;
  const startedAt = new Date(draft.view.now).toISOString();
  const next = { ...rest, startedAt, told: false };
  draft.put(next);
  // A question of the agent that was answered: the owner acted.
  if (ownerReminded || attempt.reason !== WAITS) draft.beginAnew();
  return next;
}

function timedOut(draft: EngineDraft, attempt: Attempt): number | undefined {
  const node = draft.node(attempt.node);
  const minutes = isAgentStep(node) ? node.timeout : undefined;
  if (minutes === undefined || !attempt.startedAt) return undefined;
  const ran = draft.view.now - Date.parse(attempt.startedAt);
  return ran > minutes * 60_000 ? minutes : undefined;
}

/** What follows from how the task of a running attempt stands. */
export function collectTask(
  draft: EngineDraft,
  attempt: Attempt,
  id: string,
): void {
  const task = draft.view.tasks.get(id);
  if (!task) {
    draft.hold(attempt, { kind: "canceled" }, id);
    return;
  }
  const costed =
    attempt.costUsd === task.costUsd
      ? attempt
      : { ...attempt, costUsd: task.costUsd };
  if (Task.isFinal(task.state)) {
    taskEnded(draft, costed, id, task);
    return;
  }
  if (task.state === "input-required" && task.question !== undefined) {
    asks(draft, costed, id, task.question);
    return;
  }
  answered(draft, costed);
  if (task.waitsOnHuman || task.state === "input-required") {
    if (costed.reason === undefined) draft.put({ ...costed, reason: WAITS });
    return;
  }
  const now = resumed(draft, costed);
  const minutes = timedOut(draft, now);
  if (minutes !== undefined) {
    const error = `It ran longer than ${minutes} minutes and was stopped.`;
    taintBack(draft, task);
    draft.send({ kind: "cancel", taskId: id, reason: error });
    if (now.outcome !== undefined) finished(draft, now, id);
    else failed(draft, now, error, id, !task.spent);
    return;
  }
  const idle =
    now.outcome === undefined &&
    task.state === "working" &&
    task.quiet &&
    !task.openSubtasks &&
    !task.heldElsewhere &&
    !task.ownRuns;
  if (!idle) return;
  if (!now.reminded) {
    const node = draft.node(now.node);
    const ending = isAgentStep(node)
      ? { outcomes: node.outcomes, outputs: node.outputs ?? [] }
      : { outcomes: [], outputs: [] };
    draft.put({ ...now, reminded: true });
    draft.send({
      kind: "remind",
      thread: task.thread,
      agent: task.agent,
      body: nodeReminder(now.node, ending),
    });
    return;
  }
  const { lastWords } = task;
  taintBack(draft, task);
  draft.hold(now, { kind: "no-outcome", lastWords }, id);
  draft.send({
    kind: "cancel",
    taskId: id,
    reason: "it ended its turns without `finish_node`",
  });
}
