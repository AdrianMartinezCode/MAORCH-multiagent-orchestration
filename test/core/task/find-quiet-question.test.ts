import { expect, it } from "vitest";
import { setup } from "./quiet-setup.ts";

it("finds no quiet question on a task that only asked an ordinary one", () => {
  const s = setup();
  expect(s.find()).toBeNull();
  s.apply({
    op: "update",
    taskId: "a",
    state: "input-required",
    message: "?",
  });
  expect(s.find()).toBeNull();
});

it("finds the last quiet question, open", () => {
  const s = setup();
  s.ask("first?");
  s.reply();
  s.ask("second?");
  expect(s.find()).toMatchObject({ question: "second?", open: true });
  expect(s.find()?.reply).toBeUndefined();
});

it("keeps the reply to a quiet question after a later ordinary reply", () => {
  const s = setup();
  s.ask();
  s.reply("yes");
  s.reply("also this");
  expect(s.find()?.reply?.message).toBe("yes");
  expect(s.toAgent().map((m) => m.body)).toEqual(["also this"]);
});
