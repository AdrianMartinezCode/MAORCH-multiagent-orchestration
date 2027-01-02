import { expect, it } from "vitest";
import { ListPendingApprovalsUseCase } from "../../../src/core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import { CheckThreadBusyUseCase } from "../../../src/core/message/queries/check-thread-busy/check-thread-busy.use-case.ts";
import { ListPendingQuestionsUseCase } from "../../../src/core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import { CheckThreadQuietQuery } from "../../../src/core/task/queries/check-thread-quiet/check-thread-quiet.query.ts";
import { CheckThreadQuietUseCase } from "../../../src/core/task/queries/check-thread-quiet/check-thread-quiet.use-case.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { setup } from "./setup.ts";

const quiet = (
  arrange: (s: ReturnType<typeof setup>) => void,
  ignore?: string[],
) => {
  const s = setup();
  s.task("a");
  arrange(s);
  return new CheckThreadQuietUseCase(
    s.tasks,
    new CheckThreadBusyUseCase(s.queue),
    new ListPendingApprovalsUseCase(s.approvals),
    new ListPendingQuestionsUseCase(s.questions),
  ).execute(new CheckThreadQuietQuery("task:a", ignore));
};

it("is quiet with nothing queued, pending or open", () => {
  expect(quiet(() => {})).toEqual({ quiet: true, openSubtasks: false });
});

it("is not quiet with a queued message", () => {
  expect(quiet((s) => s.message("a")).quiet).toBe(false);
});

it("is not quiet with a pending question or approval", () => {
  const asked = quiet((s) =>
    s.questions.items.push(aQuestion({ thread: "task:a" })),
  );
  const approving = quiet((s) =>
    s.approvals.items.push(anApproval({ thread: "task:a" })),
  );
  expect([asked.quiet, approving.quiet]).toEqual([false, false]);
});

it("reports open subtasks, leaving out final and ignored ones", () => {
  const arrange = (s: ReturnType<typeof setup>) => {
    s.task("b", "working", { parentTaskId: "a" });
    s.task("c", "completed", { parentTaskId: "a" });
  };
  expect(quiet(arrange).openSubtasks).toBe(true);
  expect(quiet(arrange, ["b"]).openSubtasks).toBe(false);
});
