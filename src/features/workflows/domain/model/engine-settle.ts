// One step of the engine for a run, as a pure function: it takes the run, its
// attempts and what was read of the world, and returns what to write and to send
// (w4-engine.md, "advance-run"). `handOut` is its second half: the gate is asked
// asynchronously, so each waiting attempt gets its task in a step of its own.

import type { Effort } from "../../../../core/agent/domain/model/agent-spec.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { Attempt, AttemptKey } from "./attempt.ts";
import { type BudgetState, budgetShares } from "./budget-shares.ts";
import { collectTask, effortOf, isAgentStep } from "./engine-agent-step.ts";
import {
  collectQuestion,
  handOutHumanSteps,
  isHumanStep,
  mayBeAsked,
} from "./engine-human-step.ts";
import { beginItems, fillPlaces, isForEachStep } from "./engine-items.ts";
import {
  KEPT_TURNS,
  THREAD_TURNS,
  USED,
  type UsedUpLimit,
} from "./engine-limits.ts";
import { handOutOwnerSteps, isOwnerStep } from "./engine-owner-step.ts";
import {
  type BeginStep,
  EngineDraft,
  type EngineView,
  fresh,
  keyOf,
  type Plan,
} from "./engine-plan.ts";
import { beginUnbuilt } from "./engine-unbuilt-step.ts";
import { remind } from "./engine-wait.ts";
import { usedUpMessage } from "./owner-messages.ts";
import { inputsOf } from "./run-inputs.ts";
import { type Report, runReport } from "./run-report.ts";
import { isOver, runResult } from "./run-result.ts";

export const begin: BeginStep = (draft, node, key) => {
  if (isAgentStep(node) || isOwnerStep(node)) {
    if (isForEachStep(node)) beginItems(draft, node, key);
    else draft.put(fresh(key));
  } else if (isHumanStep(node)) draft.put(fresh(key));
  else beginUnbuilt(draft, node, key);
};

/** Starts what is due and reads how each running attempt stands. */
export function collect(draft: EngineDraft): void {
  draft.startDue();
  for (const attempt of draft.view.attempts) {
    if (attempt.state !== "running") continue;
    if (attempt.by?.kind === "task") {
      collectTask(draft, attempt, attempt.by.id);
    }
    if (attempt.by?.kind === "question") collectQuestion(draft, attempt);
  }
  fillPlaces(draft);
}

/** What the run has spent, promised and still has to hand out. */
function money(draft: EngineDraft): BudgetState {
  const { run, owner, tasks } = draft.view;
  let spentUsd = 0;
  let promisedUsd = 0;
  const waiting: BudgetState["waiting"][number][] = [];
  for (const attempt of draft.all()) {
    const task =
      attempt.state === "ended" || attempt.by?.kind !== "task"
        ? undefined
        : tasks.get(attempt.by.id);
    const cost = task?.costUsd ?? attempt.costUsd;
    spentUsd += cost;
    if (task && !Task.isFinal(task.state)) {
      promisedUsd += Math.max(0, (task.budgetUsd ?? 0) - cost);
    }
    // A step of the owner takes no share: its turns are paid by its task.
    const node = draft.node(attempt.node);
    if (attempt.state !== "waiting" || !isAgentStep(node)) continue;
    if (draft.standing(attempt)?.state === "waiting") continue;
    // The node's amount is for the whole list.
    const items = draft.executionOf(attempt)?.items?.length ?? 1;
    const budgetUsd =
      node.budgetUsd === undefined || attempt.item === undefined
        ? node.budgetUsd
        : Math.floor((node.budgetUsd * 100) / items + 1e-6) / 100;
    waiting.push({
      id: keyOf(attempt),
      ...(budgetUsd !== undefined && { budgetUsd }),
    });
  }
  return {
    ...(run.budgetUsd !== undefined && { budgetUsd: run.budgetUsd }),
    ...(owner?.leftUsd !== undefined && { taskRestUsd: owner.leftUsd }),
    spentUsd,
    promisedUsd,
    waiting,
  };
}

function usedUp(draft: EngineDraft): UsedUpLimit | undefined {
  const { run, now } = draft.view;
  const hours = draft.run.graph.limits?.hours;
  if (hours !== undefined && now - Date.parse(run.startedAt) > hours * 3.6e6) {
    return "hours";
  }
  return budgetShares(money(draft)).ranOut ? "budget" : undefined;
}

function report(
  draft: EngineDraft,
  result: Report["result"],
  cutShort: Report["cutShort"],
): string {
  const state = draft.run;
  const attempts = draft.all();
  const sum = (list: readonly Attempt[]) =>
    list.reduce((total, a) => total + a.costUsd, 0);
  const ends = state.graph.nodes.flatMap((n) =>
    n.kind === "end" && state.ends.includes(n.id) ? [n] : [],
  );
  return runReport({
    ...draft.ref(),
    result,
    ends: ends.map(({ name, result }) => ({ name, result })),
    outputs: ends.flatMap((end) =>
      inputsOf(state, end).flatMap((i) => {
        if (!("entries" in i)) return [];
        const value = i.entries.at(-1)?.value;
        return [{ name: i.name, ...(value !== undefined && { value }) }];
      }),
    ),
    steps: state.executions.map((e) => {
      const own = attempts.filter(
        (a) => a.node === e.node && a.execution === e.number,
      );
      return {
        step: e.node,
        ...(e.outcome !== undefined && { outcome: e.outcome }),
        ...(e.error !== undefined && { failed: true }),
        tries: Math.max(1, ...own.map((a) => a.try)),
        costUsd: sum(own),
      };
    }),
    leftOut: state.executions.flatMap((e) =>
      e.leftOut?.length ? [{ step: e.node, count: e.leftOut.length }] : [],
    ),
    ...(cutShort && { cutShort }),
    dropped: state.dropped,
    costUsd: sum(attempts),
    tasks: attempts.flatMap((a) => (a.by?.kind === "task" ? [a.by.id] : [])),
  });
}

/** Ends every attempt that has not, and cancels the tasks that go on. */
export function endAttempts(draft: EngineDraft, why: string): void {
  const { tasks, owner, now } = draft.view;
  let tainted = false;
  for (const attempt of draft.all()) {
    if (attempt.state === "ended") continue;
    const id = attempt.by?.kind === "task" ? attempt.by.id : undefined;
    const task = id === undefined ? undefined : tasks.get(id);
    if (id !== undefined && task && !Task.isFinal(task.state)) {
      draft.send({ kind: "cancel", taskId: id, reason: why });
    }
    // No question of a run that is over stays open.
    if (attempt.state === "running" && attempt.by?.kind === "question") {
      draft.send({ kind: "withdraw", id: attempt.by.id });
    }
    tainted ||= task?.tainted === true;
    draft.put({
      ...attempt,
      state: "ended",
      error: why,
      costUsd: task?.costUsd ?? attempt.costUsd,
      endedAt: new Date(now).toISOString(),
    });
  }
  if (tainted && !owner?.tainted) draft.send({ kind: "taint-owner" });
}

const STOPS = {
  ...USED,
  errors: "the engine failed too many times in a row",
  turns: "the turns of the owner's thread are nearly used up",
  unanswered: "the owner did not act on what waited for it",
} as const;

function stop(draft: EngineDraft, why: keyof typeof STOPS): void {
  endAttempts(draft, STOPS[why]);
  draft.close("ended", "stopped");
  draft.tell(report(draft, "stopped", why));
}

/** Nothing new starts: told once, and the run ends when nothing goes on. */
function limits(draft: EngineDraft): void {
  const why = usedUp(draft);
  if (!why) return;
  const attempts = draft.all();
  const running = attempts.filter((a) => a.state === "running");
  const asking = (a: Attempt) => isHumanStep(draft.node(a.node));
  // The hours end a question that nothing else goes on beside.
  if (why === "hours" && running.length > 0 && running.every(asking)) {
    stop(draft, why);
    return;
  }
  // A question costs nothing, so the budget does not keep it from being asked.
  const free = (a: Attempt) => {
    const node = draft.node(a.node);
    return isHumanStep(node) && mayBeAsked(draft, node, why);
  };
  const due = attempts.filter((a) => a.state === "waiting");
  const waiting = due.filter((a) => !free(a));
  if (waiting.length === 0) return;
  const goesOn = running.length > 0 || due.length > waiting.length;
  if (!goesOn && !attempts.some((a) => a.state === "held")) {
    stop(draft, why);
    return;
  }
  const told = attempts.some(
    (a) => a.told && Object.values(USED).includes(a.reason ?? ""),
  );
  for (const attempt of waiting) {
    if (attempt.told && attempt.reason === USED[why]) continue;
    draft.put({ ...attempt, reason: USED[why], told: true });
  }
  if (told) return;
  const { run } = draft.view;
  const ref = draft.ref();
  draft.tell(
    usedUpMessage(
      why === "hours"
        ? { ...ref, limit: why, hours: draft.run.graph.limits?.hours ?? 0 }
        : {
            ...ref,
            limit: why,
            spentUsd: money(draft).spentUsd,
            ...(run.budgetUsd !== undefined && { budgetUsd: run.budgetUsd }),
          },
    ),
  );
}

/** Everything of a step but the hand out. */
export function settle(view: EngineView, giveUp = false): Plan {
  const draft = new EngineDraft(view, begin);
  if (view.run.status !== "open") return draft.plan();
  if (giveUp) {
    stop(draft, "errors");
    return draft.plan();
  }
  if (!view.owner || Task.isFinal(view.owner.state)) {
    endAttempts(draft, "the run was canceled");
    draft.close("canceled");
    return draft.plan();
  }
  collect(draft);
  const lastTurns = view.owner.turns >= THREAD_TURNS - KEPT_TURNS;
  // The report is the one message that still has to reach the owner.
  if (lastTurns) {
    draft.silence();
    draft.turnsLow = true;
  }
  const over = isOver(draft.run) ? runResult(draft.run) : undefined;
  if (lastTurns && !over) {
    stop(draft, "turns");
    return draft.plan();
  }
  limits(draft);
  if (!draft.isClosed) handOutHumanSteps(draft, usedUp(draft));
  if (!draft.isClosed && !usedUp(draft)) handOutOwnerSteps(draft);
  const result = runResult(draft.run);
  if (isOver(draft.run) && result) {
    draft.close("ended", result);
    const cap = draft.run.arrivals.length > 0 ? "cap" : undefined;
    draft.tell(report(draft, result, draft.run.stopped ?? cap));
  } else if (!draft.isClosed && remind(draft) === "give-up") {
    stop(draft, "unanswered");
  }
  return draft.plan();
}

export type Gate =
  | {
      readonly decision: "allow";
      readonly budgetUsd?: number;
      readonly draft: unknown;
    }
  | {
      readonly decision: "wait" | "ask" | "never";
      readonly reason: string;
      readonly rule?: string;
      readonly draft?: unknown;
    };

export type HandOut = Plan & {
  /** The task to make, and the attempt that it carries out. */
  readonly create?: {
    readonly attempt: Attempt;
    readonly draft: unknown;
    readonly budgetUsd?: number;
    readonly effort?: Effort;
    readonly tainted: boolean;
  };
};

/** The waiting attempt of `key`, when it may be handed out now. */
export function toHandOut(
  view: EngineView,
  key: AttemptKey,
): Attempt | undefined {
  const { run, owner, attempts } = view;
  if (run.status !== "open" || !owner || Task.isFinal(owner.state)) return;
  const found = attempts.find((a) => keyOf(a) === keyOf(key));
  if (found?.state !== "waiting") return;
  const draft = new EngineDraft(view, begin);
  // An item that waits for a place has its attempt already.
  if (draft.standing(found)?.state === "waiting") return;
  return usedUp(draft) ? undefined : found;
}

export function handOut(
  view: EngineView,
  key: AttemptKey,
  gate: Gate,
): HandOut {
  const draft = new EngineDraft(view, begin);
  const attempt = toHandOut(view, key);
  if (!attempt) return draft.plan();
  const waits = (reason: string) => {
    if (attempt.reason !== reason) draft.put({ ...attempt, reason });
    return draft.plan();
  };
  if (gate.decision === "wait") return waits(gate.reason);
  // An approval that was given holds for the rule that asked for it.
  const approved =
    gate.decision === "ask" &&
    attempt.approved === true &&
    gate.rule === attempt.askedRule &&
    gate.draft !== undefined;
  if (gate.decision !== "allow" && !approved) {
    draft.hold(attempt, {
      kind: gate.decision === "ask" ? "approval" : "refused",
      rule: ("rule" in gate ? gate.rule : undefined) ?? "unknown",
      why: "reason" in gate ? gate.reason : "",
    });
    return draft.plan();
  }
  const { shares } = budgetShares(money(draft));
  const share = shares.find((s) => s.id === keyOf(attempt));
  if (!share || share.waits) {
    return waits("the money left is promised to steps that run");
  }
  const node = draft.node(attempt.node);
  const effort = isAgentStep(node) ? effortOf(view, node) : undefined;
  return {
    ...draft.plan(),
    create: {
      attempt,
      draft: gate.draft,
      ...(share.usd !== undefined && { budgetUsd: share.usd }),
      ...(effort !== undefined && { effort }),
      tainted: view.owner?.tainted === true,
    },
  };
}
