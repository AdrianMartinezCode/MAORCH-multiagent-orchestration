// `decide-node` on the draft of a step: only a node that is held for the owner
// is decided, and the answer for any other says how it stands.
import { InvalidRunStepError } from "../errors/invalid-run-step.error.ts";
import type { Attempt } from "./attempt.ts";
import { isForEachStep, nextAttempt, nodeEnded } from "./engine-items.ts";
import { type EngineDraft, fresh } from "./engine-plan.ts";
import { begin, endAttempts } from "./engine-settle.ts";
import { OWNER } from "./graph.ts";
import { activeExecutions } from "./run.ts";
import { type Decision, decideNode, holdNode } from "./run-hold.ts";
import { missingInputs } from "./run-inputs.ts";
import { decideItem } from "./run-item-steps.ts";
import type { ForEachNode } from "./run-items-node.ts";

/** `fail` counts one item of a `for_each` as failed. */
export type StepDecision = Decision | { readonly kind: "fail" };

export type Decided =
  | { readonly kind: "decided" }
  | {
      readonly kind: "needs-approval";
      readonly rule: string;
      readonly reason: string;
      /** The run's graph as JSON, added by `decide-node`. */
      readonly graph?: Readonly<Record<string, unknown>>;
    }
  | { readonly kind: "refused"; readonly problems: readonly string[] };

type Decider = {
  readonly who: string;
  readonly approved: boolean;
  /** 1 for the first item of a `for_each`. */
  readonly item?: number;
};

const refused = (problem: string): Decided => ({
  kind: "refused",
  problems: [problem],
});

/** Why the step of `attempt` cannot be decided now. */
function stands(draft: EngineDraft, attempt: Attempt): Decided {
  const step = `Step \`${attempt.node}\``;
  if (attempt.state === "waiting") {
    const why = attempt.reason ? `: ${attempt.reason}` : "";
    return refused(
      `${step} waits to be handed out${why}. Nothing is to be decided.`,
    );
  }
  if (attempt.by?.kind === "run") {
    return refused(
      `${step} is carried out by the nested run \`${attempt.by.id}\`, and is not held for you. Decide its held steps with that run id, or cancel that run and then decide.`,
    );
  }
  if (attempt.by?.kind !== "task") {
    return refused(`${step} is yours to do. End it with \`finish_node\`.`);
  }
  const { id } = attempt.by;
  const task = draft.view.tasks.get(id);
  if (task?.state === "input-required" && task.question !== undefined) {
    return refused(
      `${step} waits for an answer. Give it with \`reply_task\` on task \`${id}\`, or cancel that task and then decide.`,
    );
  }
  return refused(
    `${step} is with task \`${id}\`, and is not held for you. Wait for it, or cancel the task.`,
  );
}

function notActive(draft: EngineDraft, node: string): Decided {
  const ran = draft.run.executions.some((e) => e.node === node);
  return refused(
    ran
      ? `Step \`${node}\` has ended. Nothing is to be decided.`
      : `Step \`${node}\` has not started. Nothing is to be decided.`,
  );
}

/** An item is never skipped: it has an outcome, runs again or failed. */
function decideOneItem(
  draft: EngineDraft,
  node: ForEachNode,
  attempt: Attempt,
  decision: StepDecision,
  { who, approved }: Omit<Decider, "item">,
): Decided {
  const index = attempt.item ?? 0;
  const step = `item ${index + 1} of step \`${node.id}\``;
  const held = draft.standing(attempt);
  if (attempt.state !== "held" || held?.heldFor !== "owner") {
    return stands(draft, attempt);
  }
  if (decision.kind === "skip") {
    return refused(
      `An item is not skipped. Decide \`take\`, \`again\`, \`fail\` or \`end\` for ${step}.`,
    );
  }
  const { askedRule } = attempt;
  if (decision.kind === "again" && askedRule !== undefined && !approved) {
    return {
      kind: "needs-approval",
      rule: askedRule,
      reason: attempt.reason ?? "",
    };
  }

  let next: typeof draft.run;
  try {
    next =
      decision.kind === "end"
        ? decideNode(holdNode(draft.run, node.id, "owner"), node.id, decision)
        : decideItem(draft.run, node.id, index, decision);
  } catch (e) {
    if (!(e instanceof InvalidRunStepError)) throw e;
    return refused(`${e.message}.`);
  }

  draft.beginAnew();
  draft.move(next);
  const { ownerReminded: _, ...rest } = attempt;
  const took = decision.kind === "take" ? ` \`${decision.on}\`` : "";
  draft.put({
    ...rest,
    state: "ended",
    reason: `${who} decided: ${decision.kind}${took}`,
    ...(decision.kind === "take" && {
      outcome: decision.on,
      ...(decision.outputs && { outputs: decision.outputs }),
    }),
    endedAt: new Date(draft.view.now).toISOString(),
  });
  if (decision.kind === "end") {
    endAttempts(draft, `${who} ended the run`);
    return { kind: "decided" };
  }
  if (decision.kind === "again") {
    draft.put({
      ...nextAttempt(draft, attempt),
      ...(askedRule !== undefined && { askedRule, approved: true }),
    });
  }
  nodeEnded(draft, attempt);
  return { kind: "decided" };
}

export function decideStep(
  draft: EngineDraft,
  node: string,
  decision: StepDecision,
  { who, approved, item }: Decider,
): Decided {
  const { graph } = draft.run;
  const found = graph.nodes.find((n) => n.id === node);
  if (!found || found.kind === "end") {
    const steps = graph.nodes
      .filter((n) => n.kind !== "end")
      .map((n) => `\`${n.id}\``)
      .join(", ");
    return refused(`The run has no step \`${node}\`. Its steps are ${steps}.`);
  }
  const active = activeExecutions(draft.run).find((e) => e.node === node);
  const open_ = draft
    .all()
    .filter((a) => a.node === node && a.state !== "ended");
  if (isForEachStep(found)) {
    if (item !== undefined) {
      const of = open_.find((a) => a.item === item - 1);
      if (!of) {
        return refused(`Step \`${node}\` has no item ${item} to decide.`);
      }
      return decideOneItem(draft, found, of, decision, { who, approved });
    }
    const held = open_.flatMap((a) =>
      a.state === "held" && a.item !== undefined ? [a.item + 1] : [],
    );
    if (held.length > 0 || open_.some((a) => a.item !== undefined)) {
      const which = held.sort((a, b) => a - b).join(", ") || "none";
      return refused(
        `Step \`${node}\` runs once for each item: name one with \`item\`. Held for you: ${which}.`,
      );
    }
  } else if (item !== undefined) {
    return refused(`Step \`${node}\` has no \`for_each\`: give no \`item\`.`);
  }
  if (decision.kind === "fail") {
    return refused("`fail` is for one item of a `for_each`.");
  }
  const attempt = open_.at(-1);
  if (!active || !attempt) return notActive(draft, node);
  const human = who === "the human";
  // A step whose question is open: the owner does not answer for the person.
  const open = attempt.state === "running" && attempt.by?.kind === "question";
  if (open && !human && decision.kind !== "end") {
    return refused(
      `Step \`${node}\` waits for the answer of a person. You may only decide \`end\` while it does.`,
    );
  }
  if (!open && (attempt.state !== "held" || active.heldFor !== "owner")) {
    return stands(draft, attempt);
  }
  // Nobody approved or refused, so the owner does not go past the question.
  const unanswered =
    found.kind === "human" &&
    attempt.by?.kind === "question" &&
    attempt.outcome === undefined &&
    attempt.outputs === undefined;
  if (
    unanswered &&
    !human &&
    (decision.kind === "take" || decision.kind === "skip")
  ) {
    return refused(
      `The question of step \`${node}\` was closed without an answer. You may only decide \`again\` or \`end\`.`,
    );
  }
  let taken = decision;
  // The person wrote something, and what it means was left to the owner.
  const unclear =
    found.kind === "human" &&
    attempt.outcome === undefined &&
    attempt.outputs !== undefined;
  /** The edges the owner may name; `hold` offers the same. */
  const takeable = () => {
    const ons = graph.edges
      .filter((edge) => edge.from === node && edge.to !== OWNER)
      .map((edge) => edge.on)
      .filter((on) => human || !unclear || on !== "exhausted");
    return [...new Set(ons)].map((on) => `\`${on}\``);
  };
  if (found.kind === "human" && decision.kind === "take") {
    const { outcome, outputs } = attempt;
    if (!human && unclear && decision.on === "exhausted") {
      return refused(
        `A person cannot have meant \`exhausted\`. You may take: ${takeable().join(", ")}.`,
      );
    }
    if (!human && outcome !== undefined && decision.on !== outcome) {
      return refused(
        `The person answered \`${outcome}\`, so nothing else can be taken.`,
      );
    }
    // An unclear answer is the step's `text`; the outcome is what is taken.
    if (outcome === undefined && outputs) {
      if (!human && decision.outputs) {
        return refused(
          `The outputs of step \`${node}\` are what the person wrote. Give none.`,
        );
      }
      taken = {
        ...decision,
        outputs: decision.outputs ?? {
          ...outputs,
          ...(found.multiple && { choices: [decision.on] }),
        },
      };
    }
  }
  const { askedRule } = attempt;
  if (decision.kind === "again") {
    const missing = missingInputs(draft.run, found, []);
    if (missing.length > 0) {
      return refused(
        `Step \`${node}\` cannot start: no value for ${missing.join(", ")}. Change the graph with \`revise\`, or decide \`take\`, \`skip\` or \`end\`.`,
      );
    }
    if (askedRule !== undefined && !approved) {
      return {
        kind: "needs-approval",
        rule: askedRule,
        reason: attempt.reason ?? "",
      };
    }
  }

  let next: typeof draft.run;
  try {
    const held = open ? holdNode(draft.run, node, "owner") : draft.run;
    next = decideNode(held, node, taken);
  } catch (e) {
    if (!(e instanceof InvalidRunStepError)) throw e;
    const named = takeable();
    const may =
      decision.kind === "take" && named.length > 0
        ? ` You may take: ${named.join(", ")}.`
        : "";
    return refused(`${e.message}.${may}`);
  }

  draft.beginAnew();
  draft.move(next);
  if (open && attempt.by) {
    draft.send({ kind: "withdraw", id: attempt.by.id });
  }
  const { ownerReminded: _, ...held } = attempt;
  const took = decision.kind === "take" ? ` \`${decision.on}\`` : "";
  const outputs = taken.kind === "take" ? taken.outputs : undefined;
  draft.put({
    ...held,
    state: "ended",
    reason: `${who} decided: ${decision.kind}${took}`,
    ...(decision.kind === "take" && { outcome: decision.on }),
    ...(outputs && { outputs }),
    endedAt: new Date(draft.view.now).toISOString(),
  });
  if (decision.kind === "end") endAttempts(draft, `${who} ended the run`);
  if (decision.kind === "again") {
    const execution = activeExecutions(draft.run).find((e) => e.node === node);
    if (execution) {
      const key = {
        runId: attempt.runId,
        node,
        execution: execution.number,
        try: 1,
      };
      begin(draft, found, key);
      if (askedRule !== undefined) {
        draft.put({ ...fresh(key), askedRule, approved: true });
      }
    }
  }
  return { kind: "decided" };
}
