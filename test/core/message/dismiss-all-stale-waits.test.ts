import { expect, it } from "vitest";
import { ListOpenApprovalsUseCase } from "../../../src/core/approval/queries/list-open-approvals/list-open-approvals.use-case.ts";
import { DismissAllStaleWaitsCommand } from "../../../src/core/message/commands/dismiss-all-stale-waits/dismiss-all-stale-waits.command.ts";
import { DismissAllStaleWaitsUseCase } from "../../../src/core/message/commands/dismiss-all-stale-waits/dismiss-all-stale-waits.use-case.ts";
import { DismissStaleWaitsUseCase } from "../../../src/core/message/commands/dismiss-stale-waits/dismiss-stale-waits.use-case.ts";
import type { DismissStaleWaitsPort } from "../../../src/core/message/ports/in/dismiss-stale-waits.port.ts";
import { ListPendingQuestionsUseCase } from "../../../src/core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import { CheckThreadEndedUseCase } from "../../../src/core/task/queries/check-thread-ended/check-thread-ended.use-case.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { aTask } from "../fakes/a-task.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { ImmediateUnitOfWork } from "../fakes/immediate-unit-of-work.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";
import { waitsSetup } from "./setup.ts";

function setup() {
  const s = waitsSetup();
  const tasks = new InMemoryTaskRepository();
  const listApprovals = new ListOpenApprovalsUseCase(s.approvals);
  const listQuestions = new ListPendingQuestionsUseCase(s.questions);
  return {
    ...s,
    tasks,
    listApprovals,
    listQuestions,
    dismissAll: new DismissAllStaleWaitsUseCase(
      new ImmediateUnitOfWork(),
      listApprovals,
      listQuestions,
      new DismissStaleWaitsUseCase(
        new CheckThreadEndedUseCase(tasks),
        s.dismissWaits,
      ),
    ),
  };
}

it("dismisses the waits of every ended thread and leaves live ones", () => {
  const s = setup();
  const failed = s.tasks.seed(aTask({ id: "t_1", state: "failed" })).thread;
  const canceled = s.tasks.seed(aTask({ id: "t_2", state: "canceled" })).thread;
  const live = s.tasks.seed(aTask({ id: "t_3" })).thread;
  s.approvals.add(anApproval({ id: "a1", thread: failed }));
  s.approvals.add(anApproval({ id: "a2", thread: live }));
  s.questions.insert(aQuestion({ id: "q1", thread: canceled }));
  s.questions.insert(aQuestion({ id: "q2", thread: live }));
  const out = s.dismissAll.execute(new DismissAllStaleWaitsCommand());
  expect(out.approvals.map((a) => a.id)).toEqual(["a1"]);
  expect(out.questions.map((q) => q.id)).toEqual(["q1"]);
  expect(s.approvals.get("a2")?.status).toBe("pending");
  expect(s.questions.get("q2")?.status).toBe("pending");
});

it("checks each thread with a wait once, inside one unit of work", () => {
  const s = setup();
  s.approvals.add(anApproval({ id: "a1", thread: "both" }));
  s.approvals.add(anApproval({ id: "a2", thread: "both", status: "approved" }));
  s.questions.insert(aQuestion({ id: "q1", thread: "both" }));
  s.questions.insert(aQuestion({ id: "q2", thread: "asked" }));
  let runs = 0;
  let inside = false;
  const unit: UnitOfWork = {
    run: (work) => {
      runs += 1;
      inside = true;
      try {
        return work();
      } finally {
        inside = false;
      }
    },
  };
  const checked: [string, boolean][] = [];
  const stale: DismissStaleWaitsPort = {
    execute: ({ thread }) => {
      checked.push([thread, inside]);
      return null;
    },
  };
  new DismissAllStaleWaitsUseCase(
    unit,
    s.listApprovals,
    s.listQuestions,
    stale,
  ).execute(new DismissAllStaleWaitsCommand());
  expect(runs).toBe(1);
  expect(checked.sort()).toEqual([
    ["asked", true],
    ["both", true],
  ]);
});
