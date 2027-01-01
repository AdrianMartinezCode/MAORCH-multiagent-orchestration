// The rated agent reviews a note proposed for it before anyone else is asked
// (ADR 0184). The step acts only on the gate's `ask` from amend_memory/4; an
// accept is a one-shot grant for that exact note, a reject is a deny, and
// anything else goes to the human as before.

import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import { FindAgentQuery } from "../../../core/agent/queries/find-agent/find-agent.query.ts";
import { GrantApprovalCommand } from "../../../core/approval/commands/grant-approval/grant-approval.command.ts";
import { ListPendingApprovalsQuery } from "../../../core/approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type {
  BaseContext,
  ChainContext,
  ChainState,
  Interceptor,
} from "../../../core/engine/tool-call/interceptor.ts";
import type { GateInput } from "../../../core/gate/domain/model/gate-input.ts";
import { Task } from "../../../core/task/domain/model/task.ts";
import type { Topic } from "../../memory/domain/model/topic.ts";
import { ListScopeTopicsQuery } from "../../memory/queries/list-scope-topics/list-scope-topics.query.ts";
import type { Feedback } from "../domain/model/feedback.ts";
import { type NoteReview, reviewInput } from "../domain/model/note-review.ts";
import {
  type AmendMemory,
  earlierReview,
  matchedTexts,
  REVIEW_RULE,
  refusalText,
  rejectedIn,
} from "../domain/model/proposed-note.ts";
import type { NoteReviewerGateway } from "../ports/out/note-reviewer.gateway.ts";
import { repoOf } from "./curate.ts";
import type { FeedbackAction } from "./tools.ts";

export { REJECTIONS_MAX } from "../domain/model/proposed-note.ts";

/** Unset until the server or a test chooses; a chosen null is kept. */
let reviewer: NoteReviewerGateway | null | undefined;
/** The feedback with a review running: one at a time for each. */
const underReview = new Set<string>();

/** The reviewer the step calls; null sends every note to the human. */
export function setNoteReviewer(next: NoteReviewerGateway | null): void {
  reviewer = next;
}

/** The server's reviewer, unless one was already chosen (a test's). */
export function defaultNoteReviewer(next: NoteReviewerGateway): void {
  if (reviewer === undefined) reviewer = next;
}

export const noteReviewStep: Interceptor<BaseContext> = {
  stage: "gate",
  id: "feedback:note-review",
  async run(state, next) {
    const asked = state.gateResult;
    const action = state.action as unknown as FeedbackAction | undefined;
    if (
      asked?.decision !== "ask" ||
      asked.rule !== REVIEW_RULE ||
      action?.kind !== "amend_memory"
    ) {
      return next();
    }
    // Only a bus tool call proposes a note, so this is the bus call's state.
    await review(state as unknown as ChainState, action, next);
  },
};

/** Denies the call, lets it be audited, then says why in place of the rule. */
async function refuse(
  state: ChainState,
  next: () => Promise<void>,
  content: string,
) {
  state.gateResult = { decision: "deny", rule: REVIEW_RULE };
  await next();
  state.outcome = { ...state.outcome, content };
}

async function review(
  state: ChainState,
  action: AmendMemory,
  next: () => Promise<void>,
) {
  const { ctx } = state;
  const { store } = ctx;
  const { actionKeys, listPending, grant } = ctx.approvals;
  const input = state.input as GateInput;
  const feedback = store.feedback.get(action.feedbackId);
  const task = feedback?.triageTaskId;
  if (!feedback || !task) return next();

  const key = actionKeys.keyOf(input);
  const cards = listPending
    .execute(new ListPendingApprovalsQuery())
    .filter((a) => a.agent === input.agent);
  if (cards.some((a) => a.key === key)) return next();

  const rejected = rejectedIn(feedback, task);
  const spec = ctx.agents.find.execute(new FindAgentQuery(feedback.agent));
  const topic = spec ? topicOf(ctx, spec, feedback, action) : undefined;
  // A forget may quote any fragment, so it is compared, reviewed and recorded
  // as the whole note it matches.
  let text = action.note;
  if (action.op === "forget" && spec) {
    const hits = matchedTexts(topic, action.note);
    const [hit] = hits;
    if (hits.length !== 1 || hit === undefined) {
      return refuse(
        state,
        next,
        refusalText.notOneNote(action.note, hits.length, action.topic),
      );
    }
    text = hit;
    // Another fragment of the same note has another key: one card is enough.
    const dir = notesOf(ctx, spec, feedback, action.scope).folder;
    const card = cards.find((a) => {
      if (a.action !== "amend_memory") return false;
      const asked = a.args as Omit<AmendMemory, "kind">;
      const other = store.feedback.get(asked.feedbackId);
      const theirs = matchedTexts(topic, asked.note);
      return (
        asked.op === "forget" &&
        asked.agent === action.agent &&
        asked.scope === action.scope &&
        asked.topic === action.topic &&
        // Project notes are per project: the same text elsewhere is another note.
        other !== null &&
        notesOf(ctx, spec, other, asked.scope).folder === dir &&
        theirs.length === 1 &&
        theirs[0] === hit
      );
    });
    if (card) {
      return refuse(
        state,
        next,
        refusalText.alreadyAsked(card.id, card.args.note),
      );
    }
  }
  const proposed = { ...action, note: text };
  const earlier = earlierReview(feedback, task, action, proposed);
  if (typeof earlier === "object") return refuse(state, next, earlier.refused);
  if (earlier === "asked") return next();

  if (!reviewer || !spec) return next();
  if (underReview.has(feedback.id)) {
    return refuse(state, next, refusalText.underReview);
  }

  // The write would refuse this too, but only after an accept was used up.
  if (action.op === "remember" && !topic && !action.description) {
    return refuse(state, next, refusalText.newTopic(action.topic));
  }

  underReview.add(feedback.id);
  let answer: NoteReview;
  // A throw while the input is built must release the id too.
  try {
    answer = await reviewer.review(
      reviewInput(
        spec.systemPrompt,
        proposed,
        feedback,
        ctx.store.tasks.get(feedback.taskId) ?? undefined,
        topic,
      ),
    );
  } finally {
    underReview.delete(feedback.id);
  }
  const { verdict, reason, costUsd } = answer;

  const record = () => {
    store.feedback.addAction(feedback.id, {
      kind: "review",
      op: action.op,
      scope: action.scope,
      topic: action.topic,
      note: proposed.note,
      agent: feedback.agent,
      verdict,
      reason,
      model: answer.model,
      costUsd,
      task,
      at: new Date(ctx.clock.now()).toISOString(),
    });
    if (costUsd) {
      for (const t of store.tasks.chain(task))
        store.tasks.addCost(t.id, costUsd);
    }
  };

  const now = store.tasks.get(task);
  if (!now || Task.isFinal(now.state)) {
    store.transaction(record);
    return refuse(state, next, refusalText.taskEnded(task));
  }
  if (verdict === "reject") {
    store.transaction(record);
    const text = refusalText.rejected(feedback.agent, reason, rejected + 1);
    return refuse(state, next, text);
  }
  // The review takes a while: the fragment must still match the note it saw.
  if (action.op === "forget") {
    const hits = matchedTexts(
      topicOf(ctx, spec, feedback, action),
      action.note,
    );
    if (hits.length !== 1 || hits[0] !== proposed.note) {
      store.transaction(record);
      return refuse(state, next, refusalText.changed(action.note));
    }
  }

  const { kind, ...args } = action;
  if (verdict === "accept") {
    store.transaction(() => {
      record();
      grant.execute(
        new GrantApprovalCommand(
          feedback.agent,
          {
            agent: input.agent,
            thread: ctx.trigger.thread,
            messageId: ctx.trigger.id,
            action: kind,
            args,
            key,
            rule: REVIEW_RULE,
          },
          reason,
        ),
      );
    });
    // The gate now finds the grant, and settle uses it.
    state.gateResult = await ctx.gate.decide(input);
    return next();
  }

  store.transaction(record);
  // The approval card prints its arguments, so the human sees the review.
  state.label = {
    action: kind,
    args: { ...args, review: { by: feedback.agent, verdict, reason } },
  };
  await next();
}

/** The rated agent's notes of the scope, in the rated task's project. */
function notesOf(
  ctx: ChainContext,
  spec: AgentSpec,
  feedback: Feedback,
  scope: AmendMemory["scope"],
) {
  const { store } = ctx;
  const thread =
    store.tasks.get(feedback.taskId)?.thread ?? `task:${feedback.taskId}`;
  return ctx.features.memory.listScopeTopics.execute(
    new ListScopeTopicsQuery(
      feedback.agent,
      ctx.agent.memoryRoot,
      repoOf(store, spec, thread),
      scope,
    ),
  );
}

/** The rated agent's topic the note is for. */
const topicOf = (
  ctx: ChainContext,
  spec: AgentSpec,
  feedback: Feedback,
  action: AmendMemory,
): Topic | undefined =>
  notesOf(ctx, spec, feedback, action.scope).topics.find(
    (t) => t.name === action.topic,
  );
