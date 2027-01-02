import type { ListPendingApprovalsPort } from "../../../approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../../approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { CheckAnswerTrustPort } from "../../../question/ports/in/check-answer-trust.port.ts";
import type { ListPendingQuestionsPort } from "../../../question/ports/in/list-pending-questions.port.ts";
import { CheckAnswerTrustQuery } from "../../../question/queries/check-answer-trust/check-answer-trust.query.ts";
import { ListPendingQuestionsQuery } from "../../../question/queries/list-pending-questions/list-pending-questions.query.ts";
import { Task } from "../../../task/domain/model/task.ts";
import { milestoneLine } from "../../../task/domain/model/task-milestone.ts";
import type { FindTaskChainPort } from "../../../task/ports/in/find-task-chain.port.ts";
import type { ReadEventsSincePort } from "../../../task/ports/in/read-events-since.port.ts";
import { FindTaskChainQuery } from "../../../task/queries/find-task-chain/find-task-chain.query.ts";
import { ReadEventsSinceQuery } from "../../../task/queries/read-events-since/read-events-since.query.ts";
import { Notice, type PendingNotices } from "../../domain/model/notice.ts";
import { Subscription } from "../../domain/model/subscription.ts";
import type { FindPendingNoticesPort } from "../../ports/in/find-pending-notices.port.ts";
import type { NoticeHintReader } from "../../ports/out/notice-hint.reader.ts";
import type { SubscriptionRepository } from "../../ports/out/subscription.repository.ts";
import type { FindPendingNoticesQuery } from "./find-pending-notices.query.ts";

/** Events looked at per check; the rest wait for the next one. */
const SCAN_LIMIT = 2000;
const PAGE = 500;

export class FindPendingNoticesUseCase implements FindPendingNoticesPort {
  constructor(
    private readonly subscriptions: Pick<
      SubscriptionRepository,
      "list" | "state"
    >,
    private readonly readEventsSince: ReadEventsSincePort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listPendingApprovals: ListPendingApprovalsPort,
    private readonly listPendingQuestions: ListPendingQuestionsPort,
    private readonly checkAnswerTrust: CheckAnswerTrustPort,
    private readonly noticeHints: NoticeHintReader,
  ) {}

  execute({ who }: FindPendingNoticesQuery): PendingNotices | null {
    const subs = this.subscriptions.list(who);
    const state = this.subscriptions.state(who);
    if (subs.length === 0 || !state) return null;
    const notices: Notice[] = [];
    const tasks = new Map<
      string,
      { task: Task; subs: Subscription[] } | null
    >();
    // Each task is read once per call, however much it has to tell.
    const lookup = (taskId: string) => {
      if (!tasks.has(taskId)) {
        const chain = this.findTaskChain.execute(
          new FindTaskChainQuery(taskId),
        );
        const task = chain[0];
        const covering = Subscription.matching(who.caller, subs, chain);
        tasks.set(
          taskId,
          task && covering.length > 0 ? { task, subs: covering } : null,
        );
      }
      return tasks.get(taskId) ?? null;
    };

    let cursor = state.taskCursor;
    let scanned = 0;
    let complete = false;
    while (scanned < SCAN_LIMIT) {
      const events = this.readEventsSince.execute(
        new ReadEventsSinceQuery(cursor, PAGE),
      );
      if (events.length === 0) {
        complete = true;
        break;
      }
      for (const e of events) {
        const hit = lookup(e.taskId);
        const line = hit && milestoneLine(hit.task, e);
        if (hit && line) {
          notices.push(
            Notice.milestone(
              line,
              Notice.hint(who.caller, hit.task, e, this.noticeHints.hints()),
              Notice.actionable(e) || hit.subs.some((s) => s.level === "all"),
            ),
          );
        }
      }
      cursor = events.at(-1)?.cursor ?? cursor;
      scanned += events.length;
      if (events.length < PAGE) {
        complete = true;
        break;
      }
    }

    // Approvals and questions waiting in the threads of followed tasks.
    const told = new Set(state.told);
    const waiting = new Set<string>();
    const inTask = (thread: string) => {
      const taskId = Task.idOf(thread);
      return taskId ? lookup(taskId) : null;
    };
    for (const a of this.listPendingApprovals.execute(
      new ListPendingApprovalsQuery(),
    )) {
      waiting.add(a.id);
      const hit = inTask(a.thread);
      if (!hit || told.has(a.id)) continue;
      notices.push(Notice.approval(a, hit.task.id));
      told.add(a.id);
    }
    const trusted = this.checkAnswerTrust.execute(
      new CheckAnswerTrustQuery(who.caller),
    );
    for (const q of this.listPendingQuestions.execute(
      new ListPendingQuestionsQuery(),
    )) {
      waiting.add(q.id);
      const hit = inTask(q.thread);
      if (!hit || told.has(q.id)) continue;
      notices.push(Notice.question(q, hit.task.id, trusted));
      told.add(q.id);
    }
    return {
      notices,
      next: {
        taskCursor: cursor,
        told: [...told].filter((id) => waiting.has(id)),
      },
      complete,
    };
  }
}
