import { DismissApprovalsUseCase } from "../../../src/core/approval/commands/dismiss-approvals/dismiss-approvals.use-case.ts";
import { ListPendingApprovalsUseCase } from "../../../src/core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import { AnnounceEndedThreadsUseCase } from "../../../src/core/message/commands/announce-ended-threads/announce-ended-threads.use-case.ts";
import { CancelThreadMessagesUseCase } from "../../../src/core/message/commands/cancel-thread-messages/cancel-thread-messages.use-case.ts";
import { DismissThreadWaitsUseCase } from "../../../src/core/message/commands/dismiss-thread-waits/dismiss-thread-waits.use-case.ts";
import { EndThreadUseCase } from "../../../src/core/message/commands/end-thread/end-thread.use-case.ts";
import { FailMessageUseCase } from "../../../src/core/message/commands/fail-message/fail-message.use-case.ts";
import { SendMessageCommand } from "../../../src/core/message/commands/send-message/send-message.command.ts";
import type { StoredMessage } from "../../../src/core/message/domain/model/message.ts";
import { CheckThreadBusyUseCase } from "../../../src/core/message/queries/check-thread-busy/check-thread-busy.use-case.ts";
import { FindMessageUseCase } from "../../../src/core/message/queries/find-message/find-message.use-case.ts";
import { DismissQuestionsUseCase } from "../../../src/core/question/commands/dismiss-questions/dismiss-questions.use-case.ts";
import { ListPendingQuestionsUseCase } from "../../../src/core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import { ApplyTaskChangesUseCase } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.use-case.ts";
import { CancelSubtasksUseCase } from "../../../src/core/task/commands/cancel-subtasks/cancel-subtasks.use-case.ts";
import { CancelThreadTaskUseCase } from "../../../src/core/task/commands/cancel-thread-task/cancel-thread-task.use-case.ts";
import { ChargeTaskUseCase } from "../../../src/core/task/commands/charge-task/charge-task.use-case.ts";
import { FailTaskUseCase } from "../../../src/core/task/commands/fail-task/fail-task.use-case.ts";
import { FailTaskRunUseCase } from "../../../src/core/task/commands/fail-task-run/fail-task-run.use-case.ts";
import { MoveTaskUseCase } from "../../../src/core/task/commands/move-task/move-task.use-case.ts";
import { NotifyTaskCallerUseCase } from "../../../src/core/task/commands/notify-task-caller/notify-task-caller.use-case.ts";
import { RecordTaskToolCallUseCase } from "../../../src/core/task/commands/record-task-tool-call/record-task-tool-call.use-case.ts";
import { SettleTaskRunUseCase } from "../../../src/core/task/commands/settle-task-run/settle-task-run.use-case.ts";
import { StartTaskRunUseCase } from "../../../src/core/task/commands/start-task-run/start-task-run.use-case.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskState } from "../../../src/core/task/domain/model/task-state.ts";
import { CheckThreadQuietUseCase } from "../../../src/core/task/queries/check-thread-quiet/check-thread-quiet.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { FakeTaskBranchReader } from "../fakes/fake-task-branch.reader.ts";
import { FakeTaskHoldReader } from "../fakes/fake-task-hold.reader.ts";
import { ImmediateUnitOfWork } from "../fakes/immediate-unit-of-work.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";
import { InMemoryQuestionRepository } from "../fakes/in-memory-question.repository.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import { sendMessageInto } from "../fakes/send-message-into.ts";

export function setup() {
  const tasks = new InMemoryTaskRepository();
  const queue = new InMemoryMessageQueue();
  const approvals = new InMemoryApprovalRepository();
  const questions = new InMemoryQuestionRepository();
  const events = new RecordingEvents();
  const holds = new FakeTaskHoldReader();
  const branches = new FakeTaskBranchReader();
  const unitOfWork = new ImmediateUnitOfWork();

  const clock = new FakeClock();
  const moveTask = new MoveTaskUseCase(tasks, clock);

  const send = sendMessageInto(queue);
  const notify = new NotifyTaskCallerUseCase(send);
  const dismissWaits = new DismissThreadWaitsUseCase(
    new DismissApprovalsUseCase(approvals, clock),
    new DismissQuestionsUseCase(questions, clock),
  );
  const endThread = new EndThreadUseCase(queue, dismissWaits);
  const announce = new AnnounceEndedThreadsUseCase(events);
  const cancelSubtasks = new CancelSubtasksUseCase(tasks, moveTask, endThread);
  const fail = new FailTaskUseCase(
    moveTask,
    endThread,
    dismissWaits,
    cancelSubtasks,
    notify,
  );
  const charge = new ChargeTaskUseCase(tasks, unitOfWork);

  /** A task in `state`, asked for by the agent `boss` from thread `chat`. */
  const task = (
    id: string,
    state: TaskState = "working",
    more: Partial<Task> = {},
  ) => tasks.seed(aTask({ id, replyThread: "chat", state, ...more }));

  /** A message in the task's thread, already in the queue. */
  const message = (id: string, more: Partial<StoredMessage> = {}) => {
    const { id: messageId } = send.execute(
      new SendMessageCommand({
        thread: Task.threadOf(id),
        from: "boss",
        to: "worker",
        kind: "task",
        body: "go",
        hops: 0,
      }),
    );
    const stored = queue.get(messageId);
    if (!stored) throw new Error(`no message ${messageId}`);
    return Object.assign(stored, more);
  };

  return {
    tasks,
    queue,
    approvals,
    questions,
    events,
    holds,
    branches,
    clock,
    task,
    message,
    moveTask,
    notify,
    cancelSubtasks,
    fail,
    charge,
    apply: new ApplyTaskChangesUseCase(
      tasks,
      moveTask,
      new CancelThreadMessagesUseCase(queue),
      send,
      endThread,
      cancelSubtasks,
      notify,
      fail,
      clock,
    ),
    start: new StartTaskRunUseCase(tasks, moveTask),
    settle: new SettleTaskRunUseCase(
      tasks,
      moveTask,
      new CheckThreadQuietUseCase(
        tasks,
        new CheckThreadBusyUseCase(queue),
        new ListPendingApprovalsUseCase(approvals),
        new ListPendingQuestionsUseCase(questions),
      ),
      holds,
      charge,
      fail,
      notify,
    ),
    failRun: new FailTaskRunUseCase(
      tasks,
      new FindMessageUseCase(queue),
      new FailMessageUseCase(queue),
      queue.maxAttempts,
      new CheckThreadBusyUseCase(queue),
      unitOfWork,
      events,
      fail,
      notify,
      announce,
      branches,
    ),
    cancelThread: new CancelThreadTaskUseCase(moveTask, cancelSubtasks, notify),
    record: new RecordTaskToolCallUseCase(tasks, new FindMessageUseCase(queue)),
  };
}
