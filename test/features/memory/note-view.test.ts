import { describe, expect, it } from "vitest";
import {
  matchesFilter,
  noteId,
  noteTag,
  noteViews,
} from "../../../src/features/memory/domain/model/note-view.ts";
import type { Topic } from "../../../src/features/memory/domain/model/topic.ts";

const digest = (text: string) => `${text.replaceAll("\0", "|")}0123456789ab`;
const topic: Topic = {
  name: "pipeline",
  description: "about pipeline",
  always: false,
  modified: "2026-01-02T00:00:00.000Z",
  notes: ["use pnpm <!-- msg:m1 -->", "plain"],
};
const at = {
  scope: "project" as const,
  project: { key: "app", path: "/r/app" },
  dir: "/m/coder/projects/app",
  topic,
};

describe("note-view", () => {
  it("noteId is n_ and 12 characters of the digest of where the note is and what it says", () => {
    const seen: string[] = [];
    const spy = (text: string) => {
      seen.push(text);
      return "abcdef0123456789";
    };
    expect(noteId(spy, "coder", "role", null, "t", "x")).toBe("n_abcdef012345");
    noteId(spy, "coder", "project", "app", "t", "x");
    expect(seen).toEqual([
      "coder\0role\0\0t\0x",
      "coder\0project\0app\0t\0x",
    ]);
  });

  it("noteTag is the tag of a trailing msg comment", () => {
    expect(noteTag("a <!-- msg:fb_1 -->")).toBe("fb_1");
    expect(noteTag("a <!-- msg:m1 --> b")).toBeNull();
    expect(noteTag("a")).toBeNull();
  });

  it("matchesFilter matches scope, project key and topic name", () => {
    expect(matchesFilter(at, {})).toBe(true);
    expect(
      matchesFilter(at, {
        scope: "project",
        project: "app",
        topic: "pipeline",
      }),
    ).toBe(true);
    expect(matchesFilter(at, { scope: "role" })).toBe(false);
    expect(matchesFilter(at, { project: "other" })).toBe(false);
    expect(matchesFilter(at, { topic: "other" })).toBe(false);
    expect(
      matchesFilter(
        { ...at, scope: "role", project: null },
        { project: "app" },
      ),
    ).toBe(false);
  });

  it("noteViews gives each note its view, origin and pending change", () => {
    const short = (text: string) =>
      text.endsWith("plain") ? "bbbbbbbbbbbbbbbb" : "aaaaaaaaaaaaaaaa";
    const views = noteViews(at, {
      agent: "coder",
      digest: short,
      originOf: (line) =>
        line.includes("msg:m1")
          ? { task: "t_1", created: "2026-01-01T00:00:00.000Z" }
          : { task: null, created: null },
      pending: new Map([["n_aaaaaaaaaaaa", "c1"]]),
    });
    const base = {
      agent: "coder",
      scope: "project",
      project: { key: "app", path: "/r/app" },
      topic: "pipeline",
      topic_modified: "2026-01-02T00:00:00.000Z",
      read_only: false,
    };
    expect(views).toEqual([
      {
        note: "use pnpm <!-- msg:m1 -->",
        view: {
          ...base,
          id: "n_aaaaaaaaaaaa",
          text: "use pnpm",
          origin_task: "t_1",
          created: "2026-01-01T00:00:00.000Z",
          pending_change: "c1",
        },
      },
      {
        note: "plain",
        view: {
          ...base,
          id: "n_bbbbbbbbbbbb",
          text: "plain",
          origin_task: null,
          created: null,
          pending_change: null,
        },
      },
    ]);
  });

  it("noteViews marks the notes of a read-only topic", () => {
    const views = noteViews(
      { ...at, topic: { ...topic, readOnly: true } },
      {
        agent: "coder",
        digest,
        originOf: () => ({ task: null, created: null }),
        pending: new Map(),
      },
    );
    expect(views.map((v) => v.view.read_only)).toEqual([true, true]);
  });
});
