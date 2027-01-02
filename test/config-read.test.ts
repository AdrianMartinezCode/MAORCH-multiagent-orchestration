import { expect, it } from "vitest";
import { configRead } from "../src/adapters/out/definitions/config-read.ts";

it("a bug is not turned into a broken file", () => {
  const bug = new TypeError("undefined is not a function");
  expect(() =>
    configRead("/x", () => {
      throw bug;
    }),
  ).toThrow(bug);
});
