import { expect, it } from "vitest";
import { required } from "../../../src/core/engine/tool-call/required.ts";

it("returns the value, also when it is falsy", () => {
  expect(required("x", "thing")).toBe("x");
  expect(required("", "thing")).toBe("");
  expect(required(0, "thing")).toBe(0);
  expect(required(false, "thing")).toBe(false);
});

it("throws an error naming the value when it is undefined", () => {
  expect(() => required(undefined, "the thread")).toThrow("the thread");
});

it("throws an error naming the value when it is null", () => {
  expect(() => required(null, "the thread")).toThrow("the thread");
});
