import { expect, it } from "vitest";
import { Schedule } from "../../../src/core/schedule/domain/model/schedule.ts";

const fields: Schedule = {
  name: "nightly",
  to: "worker",
  body: "go",
  every: { n: 1, unit: "d" },
};

it("creates a schedule without an at key when none is given", () => {
  const made = Schedule.create(fields);
  expect(made).toStrictEqual(fields);
  expect(Object.keys(made)).toEqual(["name", "to", "body", "every"]);
});

it("creates a schedule with the time given", () => {
  const given = { ...fields, at: { hour: 3, minute: 30 } };
  const made = Schedule.create(given);
  expect(made).toStrictEqual(given);
  expect(Object.keys(made)).toEqual(["name", "to", "body", "every", "at"]);
});
