import { expect, it } from "vitest";
import { setup } from "./quiet-setup.ts";

it("withdraws the open quiet question, setting the task to work again", () => {
  const s = setup();
  s.ask();
  expect(s.withdraw(s.find()?.seq as number)).toBe(true);
  expect(s.state()).toBe("working");
  expect(s.toAgent()).toEqual([]);
  expect(s.find()).toMatchObject({ open: false });
  expect(s.find()?.reply).toBeUndefined();
});

it("does not read a reply made after a withdrawal as the answer", () => {
  const s = setup();
  s.ask();
  s.withdraw(s.find()?.seq as number);
  const { queued } = s.reply("late");
  expect(s.find()?.reply).toBeUndefined();
  expect(queued.map((m) => [m.to, m.body])).toEqual([["worker", "late"]]);
});

it("does not withdraw a question that is not the open one", () => {
  const s = setup();
  s.ask("first?");
  const first = s.find()?.seq as number;
  s.reply();
  expect(s.withdraw(first)).toBe(false);
  s.ask("second?");
  expect(s.withdraw(first)).toBe(false);
  expect(s.state()).toBe("input-required");
  expect(s.find()).toMatchObject({ question: "second?", open: true });
});
