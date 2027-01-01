// @vitest-environment jsdom
// A page load finds the turns already running in the log's claimed messages.
import { describe, expect, it } from "vitest";
import { initialState, reducer, shownState } from "../src/model.ts";
import type { AgentCard, LogRow } from "../src/wire.ts";
import { message, ready, stubPage, world } from "./page-harness.tsx";

stubPage();

const claimed = (to = "planner") => message({ to, status: "claimed" });
const load = (rows: LogRow[], state = initialState) =>
  reducer(state, { type: "log", rows });

describe("running turns read from the log", () => {
  it("shows the thinking row after a page load", async () => {
    world.agents = world.agents.map((a) =>
      a.id === "planner" ? { ...a, state: "thinking", running: 1 } : a,
    );
    world.log = [claimed()];
    await ready();
    const thinking = [...document.querySelectorAll(".line.thinking b")];
    expect(thinking.map((e) => e.textContent)).toEqual(["planner"]);
  });

  it("marks a claimed message's thread as the one the agent thinks in", () => {
    const state = load([claimed()]);
    expect(state.thinking.m1).toMatchObject({ to: "planner", thread: "t1" });
    const planner = { id: "planner", state: "thinking" } as AgentCard;
    expect(shownState(state, planner, "t9")).toBe("idle");
  });

  it("adds no row for a claimed message to a human or an external peer", () => {
    expect(load([claimed("human")]).thinking).toEqual({});
    expect(load([claimed("external:x")]).thinking).toEqual({});
  });

  it("adds no row for a done message", () => {
    expect(load([message({ status: "done" })]).thinking).toEqual({});
  });

  it("drops the row when a reload finds the message done", () => {
    const state = load([message({ status: "done" })], load([claimed()]));
    expect(state.thinking).toEqual({});
  });
});
