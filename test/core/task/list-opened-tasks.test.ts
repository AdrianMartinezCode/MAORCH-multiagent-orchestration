// The tasks that the server opened for a conversation.
import { expect, it } from "vitest";
import { ListOpenedTasksQuery } from "../../../src/core/task/queries/list-opened-tasks/list-opened-tasks.query.ts";
import { ListOpenedTasksUseCase } from "../../../src/core/task/queries/list-opened-tasks/list-opened-tasks.use-case.ts";
import { setup } from "./setup.ts";

it("lists the human's tasks whose result is told in the thread", () => {
  const s = setup();
  s.task("a", "completed", { requestedBy: "human", replyThread: "chat" });
  s.task("b", "working", { requestedBy: "boss", replyThread: "chat" });
  s.task("c", "working", { requestedBy: "human", replyThread: "other" });
  s.task("d", "working", { requestedBy: "human", replyThread: "third" });

  const found = new ListOpenedTasksUseCase(s.tasks).execute(
    new ListOpenedTasksQuery("chat"),
  );

  expect(found).toHaveLength(1);
  expect(found[0]).toMatchObject({ requestedBy: "human", state: "completed" });
});
