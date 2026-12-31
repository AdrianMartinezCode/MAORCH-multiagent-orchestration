import { expect, it } from "vitest";
import { DismissStaleWaitsCommand } from "../../../src/core/message/commands/dismiss-stale-waits/dismiss-stale-waits.command.ts";
import { DismissStaleWaitsUseCase } from "../../../src/core/message/commands/dismiss-stale-waits/dismiss-stale-waits.use-case.ts";
import { CheckThreadEndedUseCase } from "../../../src/core/task/queries/check-thread-ended/check-thread-ended.use-case.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { aTask } from "../fakes/a-task.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";
import { waitsSetup } from "./setup.ts";

function setup() {
  const s = waitsSetup();
  const tasks = new InMemoryTaskRepository();
  return {
    ...s,
    tasks,
    dismiss: new DismissStaleWaitsUseCase(
      new CheckThreadEndedUseCase(tasks),
      s.dismissWaits,
    ),
  };
}

it.each(["canceled", "failed"] as const)(
  "dismisses the waits of a thread whose task is %s and says why",
  (state) => {
    const s = setup();
    const { thread } = s.tasks.seed(aTask({ state }));
    s.approvals.add(anApproval({ thread }));
    s.questions.insert(aQuestion({ thread }));
    const out = s.dismiss.execute(new DismissStaleWaitsCommand(thread));
    expect(out).toMatchObject({
      thread,
      ids: [],
      why: `task t_1 is ${state}`,
    });
    expect(out?.approvals.map((a) => [a.id, a.reason])).toEqual([
      ["a1", `dismissed: task t_1 is ${state}`],
    ]);
    expect(out?.questions.map((q) => q.id)).toEqual(["q1"]);
  },
);

it("returns null and changes nothing when the thread is live", () => {
  const s = setup();
  const { thread } = s.tasks.seed(aTask({ state: "working" }));
  s.approvals.add(anApproval({ thread }));
  s.questions.insert(aQuestion({ thread }));
  expect(s.dismiss.execute(new DismissStaleWaitsCommand(thread))).toBeNull();
  expect(s.approvals.get("a1")?.status).toBe("pending");
  expect(s.questions.get("q1")?.status).toBe("pending");
});
