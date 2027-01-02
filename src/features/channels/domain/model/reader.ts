// The instance of one task as a channel it is in sees it.

import type { Task } from "../../../../core/task/domain/model/task.ts";
import type { JoinedChannel } from "./membership.ts";
import type { Reader } from "./pending.ts";

export function readerOf(taskId: string, joined: JoinedChannel): Reader {
  const task = joined.members.find((member) => member.id === taskId) as Task;
  return {
    taskId,
    agent: task.agent,
    ownsChannel: joined.ownsChannel,
    since: task.createdAt,
    firstOfAgent: !joined.members.some(
      (other) =>
        other.agent === task.agent &&
        other.id !== taskId &&
        other.createdAt < task.createdAt,
    ),
  };
}
