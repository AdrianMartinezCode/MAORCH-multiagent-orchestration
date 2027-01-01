// The rated agent reviews a note proposed for it before anyone else is asked
// (ADR 0184): everything that decides what becomes of a proposal the gate would
// ask about. It knows nothing of the chain that asks it.

import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import { GrantApprovalCommand } from "../../../../core/approval/commands/grant-approval/grant-approval.command.ts";
import type { Approval } from "../../../../core/approval/domain/model/approval.ts";
import type { GrantApprovalPort } from "../../../../core/approval/ports/in/grant-approval.port.ts";
import type { ListPendingApprovalsPort } from "../../../../core/approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../../../core/approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { ChargeTaskCommand } from "../../../../core/task/commands/charge-task/charge-task.command.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import { workspaceOf } from "../../../../core/task/domain/model/task-workspace.ts";
import type { ChargeTaskPort } from "../../../../core/task/ports/in/charge-task.port.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import type { FindThreadTaskPort } from "../../../../core/task/ports/in/find-thread-task.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { FindThreadTaskQuery } from "../../../../core/task/queries/find-thread-task/find-thread-task.query.ts";
import type { Topic } from "../../../memory/domain/model/topic.ts";
import type {
  ListScopeTopicsPort,
  ScopeTopics,
} from "../../../memory/ports/in/list-scope-topics.port.ts";
import { ListScopeTopicsQuery } from "../../../memory/queries/list-scope-topics/list-scope-topics.query.ts";
import type { Feedback } from "../../domain/model/feedback.ts";
import {
  type NoteReview,
  reviewInput,
} from "../../domain/model/note-review.ts";
import {
  type AmendMemory,
  earlierReview,
  matchedTexts,
  REVIEW_RULE,
  refusalText,
  rejectedIn,
} from "../../domain/model/proposed-note.ts";
import type {
  NoteReviewOutcome,
  ReviewNotePort,
} from "../../ports/in/review-note.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import type { NoteReviewerGateway } from "../../ports/out/note-reviewer.gateway.ts";
import type { NoteReviewRegistry } from "./note-review.registry.ts";
import type { ReviewNoteCommand } from "./review-note.command.ts";

/** The rated agent, and where its notes for the rated task are. */
type Rated = { spec: AgentSpec; memoryRoot: string };

const refused = (text: string): NoteReviewOutcome => ({
  answer: "refused",
  text,
});

export class ReviewNoteUseCase implements ReviewNotePort {
  constructor(
    private readonly feedback: Pick<FeedbackRepository, "get" | "addAction">,
    private readonly listPending: ListPendingApprovalsPort,
    private readonly grant: GrantApprovalPort,
    private readonly findAgent: FindAgentPort,
    private readonly findThreadTask: FindThreadTaskPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly chargeTask: ChargeTaskPort,
    private readonly listScopeTopics: ListScopeTopicsPort,
    /** With none, every note goes to the human. */
    private readonly reviewer: NoteReviewerGateway | undefined,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Pick<Clock, "now">,
    private readonly underReview: NoteReviewRegistry,
  ) {}

  async execute({
    action,
    call,
    memoryRoot,
  }: ReviewNoteCommand): Promise<NoteReviewOutcome> {
    const feedback = this.feedback.get(action.feedbackId);
    const task = feedback?.triageTaskId;
    if (!feedback || !task) return { answer: "none" };

    const cards = this.listPending
      .execute(new ListPendingApprovalsQuery())
      .filter((a) => a.agent === call.agent);
    if (cards.some((a) => a.key === call.key)) return { answer: "none" };

    const spec = this.findAgent.execute(new FindAgentQuery(feedback.agent));
    const rated = spec ? { spec, memoryRoot } : undefined;
    const topic = rated && this.topicOf(rated, feedback, action);
    // A forget may quote any fragment, so it is compared, reviewed and
    // recorded as the whole note it matches.
    let note = action.note;
    if (action.op === "forget" && rated) {
      const hits = matchedTexts(topic, action.note);
      const [hit] = hits;
      if (hits.length !== 1 || hit === undefined) {
        return refused(
          refusalText.notOneNote(action.note, hits.length, action.topic),
        );
      }
      note = hit;
      // Another fragment of the same note has another key: one card is enough.
      const card = this.waitingForget(cards, rated, feedback, action, hit);
      if (card) {
        return refused(refusalText.alreadyAsked(card.id, card.args["note"]));
      }
    }
    const proposed = { ...action, note };
    const earlier = earlierReview(feedback, task, action, proposed);
    if (typeof earlier === "object") return refused(earlier.refused);
    if (earlier === "asked") return { answer: "none" };

    const { reviewer } = this;
    if (!reviewer || !rated) return { answer: "none" };
    if (this.underReview.has(feedback.id)) {
      return refused(refusalText.underReview);
    }
    // The write would refuse this too, but only after an accept was used up.
    if (action.op === "remember" && !topic && !action.description) {
      return refused(refusalText.newTopic(action.topic));
    }

    this.underReview.add(feedback.id);
    let answer: NoteReview;
    // A throw while the input is built must release the id too.
    try {
      answer = await reviewer.review(
        reviewInput(
          rated.spec.systemPrompt,
          proposed,
          feedback,
          this.taskOf(feedback.taskId),
          topic,
        ),
      );
    } finally {
      this.underReview.remove(feedback.id);
    }
    const { verdict, reason, costUsd } = answer;
    const record = () => {
      this.feedback.addAction(feedback.id, {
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
        at: new Date(this.clock.now()).toISOString(),
      });
      if (costUsd) {
        this.chargeTask.execute(new ChargeTaskCommand(`task:${task}`, costUsd));
      }
    };
    const refusedAfter = (text: string) => {
      this.unitOfWork.run(record);
      return refused(text);
    };

    const now = this.taskOf(task);
    if (!now || Task.isFinal(now.state)) {
      return refusedAfter(refusalText.taskEnded(task));
    }
    if (verdict === "reject") {
      // Counted before this one is recorded.
      const rejected = rejectedIn(feedback, task) + 1;
      return refusedAfter(
        refusalText.rejected(feedback.agent, reason, rejected),
      );
    }
    // The review takes a while: the fragment must still match the note it saw.
    if (action.op === "forget") {
      const hits = matchedTexts(
        this.topicOf(rated, feedback, action),
        action.note,
      );
      if (hits.length !== 1 || hits[0] !== proposed.note) {
        return refusedAfter(refusalText.changed(action.note));
      }
    }
    if (verdict !== "accept") {
      this.unitOfWork.run(record);
      return {
        answer: "unsure",
        review: { by: feedback.agent, verdict, reason },
      };
    }
    const { kind, ...args } = action;
    this.unitOfWork.run(() => {
      record();
      this.grant.execute(
        new GrantApprovalCommand(
          feedback.agent,
          { ...call, action: kind, args, rule: REVIEW_RULE },
          reason,
        ),
      );
    });
    return { answer: "granted" };
  }

  /** A pending forget of the same whole note, quoted by another fragment. */
  private waitingForget(
    cards: readonly Approval[],
    rated: Rated,
    feedback: Feedback,
    action: AmendMemory,
    hit: string,
  ): Approval | undefined {
    const { folder, topics } = this.notesOf(rated, feedback, action.scope);
    const topic = topics.find((t) => t.name === action.topic);
    return cards.find((card) => {
      const { op, agent, scope, feedbackId, note } = card.args;
      if (
        card.action !== "amend_memory" ||
        op !== "forget" ||
        agent !== action.agent ||
        scope !== action.scope ||
        card.args["topic"] !== action.topic ||
        typeof feedbackId !== "string" ||
        typeof note !== "string"
      ) {
        return false;
      }
      const other = this.feedback.get(feedbackId);
      const theirs = matchedTexts(topic, note);
      // Project notes are per project: the same text elsewhere is another note.
      return (
        other !== null &&
        this.notesOf(rated, other, action.scope).folder === folder &&
        theirs.length === 1 &&
        theirs[0] === hit
      );
    });
  }

  private taskOf(id: string): Task | undefined {
    return this.findTaskChain.execute(new FindTaskChainQuery(id))[0];
  }

  /** The rated agent's notes of the scope, in the rated task's project. */
  private notesOf(
    { spec, memoryRoot }: Rated,
    feedback: Feedback,
    scope: AmendMemory["scope"],
  ): ScopeTopics {
    const thread =
      this.taskOf(feedback.taskId)?.thread ?? `task:${feedback.taskId}`;
    const task = this.findThreadTask.execute(new FindThreadTaskQuery(thread));
    return this.listScopeTopics.execute(
      new ListScopeTopicsQuery(
        feedback.agent,
        memoryRoot,
        workspaceOf(task, spec)?.repo ?? null,
        scope,
      ),
    );
  }

  /** The rated agent's topic the note is for. */
  private topicOf(
    rated: Rated,
    feedback: Feedback,
    action: AmendMemory,
  ): Topic | undefined {
    return this.notesOf(rated, feedback, action.scope).topics.find(
      (t) => t.name === action.topic,
    );
  }
}
