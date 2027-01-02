// `decide-node` on the draft of a step: only a node that is held for the owner
// is decided, and the answer for any other says how it stands.
import { InvalidRunStepError } from "../errors/invalid-run-step.error.ts";
import type { Attempt } from "./attempt.ts";
import { type EngineDraft, fresh } from "./engine-plan.ts";
import { begin, endAttempts } from "./engine-settle.ts";
import { OWNER } from "./graph.ts";
import { activeExecutions } from "./run.ts";
import { type Decision, decideNode, holdNode } from "./run-hold.ts";
import { missingInputs } from "./run-inputs.ts";

export type Decided =
  | { readonly kind: "decided" }
  | {
      readonly kind: "needs-approval";
      readonly rule: string;
      readonly reason: string;
    }
  | { readonly kind: "refused"; readonly problems: readonly string[] };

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

export function decideStep(
  draft: EngineDraft,
  node: string,
  decision: Decision,
  { who, approved }: { readonly who: string; readonly approved: boolean },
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
  const attempt = draft
    .all()
    .findLast((a) => a.node === node && a.state !== "ended");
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
  if (found.kind === "human" && decision.kind === "take") {
    const { outcome, outputs } = attempt;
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
    const takeable = graph.edges
      .filter((edge) => edge.from === node && edge.to !== OWNER)
      .map((edge) => `\`${edge.on}\``);
    const may =
      decision.kind === "take" && takeable.length > 0
        ? ` You may take: ${[...new Set(takeable)].join(", ")}.`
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
