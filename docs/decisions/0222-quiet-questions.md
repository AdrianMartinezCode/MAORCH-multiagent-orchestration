# 0222. Questions whose answer wakes nobody

- Status: accepted
- Date: 2027-01-02

## Context

An answer to a question is a message that wakes the agent which asked ([0055](0055-questions-to-the-human.md), [0065](0065-tasks-on-the-queue.md)). The engine of workflow graphs ([0221](0221-workflow-graphs.md)) asks a person, or the caller of the owner's task, and acts on the answer itself. A woken owner would read "approve" and might do the next step while the engine does it too.

## Decision

The core takes quiet questions. Their answer is stored and announced as always, and no message is sent.

- **To the human.** `NewQuestion` has either a `messageId` or `quiet: true`, never both. A quiet question is exactly one with no message, so SQLite keeps it as an empty `message_id`: no column and no schema version.
- **To a task's caller.** The `update` change to `input-required` takes `quiet: true`, and the `task.state` event keeps it. It is refused, with an error, on a task that is not working. The reply's `message` event names the question it answers (`answers: <seq>`), so a later reply is never read as the answer.
- **While it is open** a turn's start and end leave it open, and a turn that does not commit does not fail the task. The task's agent may still fail the task, but `update_task` with `input-required` or `completed` is refused. A change that passed that check before the question was asked is dropped at commit, and the server tells the agent.
- **Read and take back.** `find-question` and `withdraw-question`; `find-quiet-question` and `withdraw-task-question`.

## Consequences

- After a quiet answer or a take back the task is working with nothing queued. The core does not keep it open: whoever asked holds the task until it has read the answer.
- A quiet question to the human is not a reason to spare a task: a turn that fails and leaves the thread quiet fails it and dismisses the question, as with any question to the human.
- An agent that already has the question of a withdrawn quiet ask in its inbox may still reply. That is an ordinary reply to a working task, and it wakes the task's agent.
- Code from before this change reads a quiet question's empty `message_id` as a message, and answering one there would send a reply to no message.
