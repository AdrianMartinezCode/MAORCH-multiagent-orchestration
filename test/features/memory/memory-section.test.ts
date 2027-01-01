import { describe, expect, it } from "vitest";
import {
  CLAUDE_MAX,
  GUIDANCE,
  INDEX_MAX,
  INLINE_MAX,
  NOTE_MAX,
  PROJECT_OFF,
  renderClaudeNotes,
  renderMemory,
  TOPIC_NOTES_MAX,
} from "../../../src/features/memory/domain/model/memory-section.ts";
import type { Topic } from "../../../src/features/memory/domain/model/topic.ts";

const topic = (name: string, more: Partial<Topic> = {}): Topic => ({
  name,
  description: `about ${name}`,
  always: false,
  modified: "2026-01-02T00:00:00.000Z",
  notes: ["n"],
  ...more,
});

describe("memory-section", () => {
  it("keeps the limits and texts", () => {
    expect([
      NOTE_MAX,
      TOPIC_NOTES_MAX,
      INDEX_MAX,
      INLINE_MAX,
      CLAUDE_MAX,
    ]).toEqual([300, 30, 40, 60, 20]);
    expect(GUIDANCE).toMatch(/^Role notes \(true in any project\)/);
    expect(PROJECT_OFF).toBe(
      "Project notes are off: this turn has no workspace.",
    );
  });

  it("renderMemory says there are no notes, and that project notes are off without a workspace", () => {
    const none = { legacy: null, role: [], project: null };
    expect(renderMemory(none)).toBe(
      `${GUIDANCE}\n\nNo notes yet.\n\n${PROJECT_OFF}`,
    );
    expect(
      renderMemory({
        ...none,
        project: { key: "app", repo: "/r/app", topics: [] },
      }),
    ).toBe(`${GUIDANCE}\n\nNo notes yet.`);
  });

  it("renderMemory puts legacy first and sorts role and project newest first", () => {
    const old = topic("old", { modified: "2026-01-01T00:00:00.000Z" });
    const fresh = topic("fresh", {
      always: true,
      notes: ["a <!-- msg:m1 -->", "b"],
    });
    const role = [old, fresh];
    const legacy = topic("legacy", { modified: null, readOnly: true });
    const topics = [old, fresh];
    const out = renderMemory({
      legacy,
      role,
      project: { key: "app", repo: "/r/app", topics },
    });
    const block = [
      "- `fresh` (2 notes, 2026-01-02): about fresh",
      "  - a",
      "  - b",
      "- `old` (1 note, 2026-01-01): about old",
    ];
    expect(out).toBe(
      [
        GUIDANCE,
        "",
        "### Role",
        "- `legacy` (1 note, read-only): about legacy; run `pnpm cli memory import`",
        ...block,
        "### Project `app` (/r/app)",
        ...block,
      ].join("\n"),
    );
    expect(role).toEqual([old, fresh]);
    expect(topics).toEqual([old, fresh]);
  });

  it("renderMemory hides topics over the index limit and does not inline over the note limit", () => {
    const big = topic("big", {
      always: true,
      modified: "2026-02-01T00:00:00.000Z",
      notes: Array.from({ length: INLINE_MAX + 1 }, (_, i) => `n${i}`),
    });
    const rest = Array.from({ length: INDEX_MAX + 1 }, (_, i) =>
      topic(`t${i}`),
    );
    const out = renderMemory({
      legacy: null,
      role: [big, ...rest],
      project: null,
    });
    expect(out).toContain(
      "- `big` (61 notes, 2026-02-01): about big (always, not inlined: over the limit)",
    );
    expect(out).not.toContain("  - n0");
    expect(out).toContain(PROJECT_OFF);
    expect(out).toMatch(
      /\n…and 2 more topics: consolidate them with recall and forget\.$/,
    );
  });

  it("renderClaudeNotes lists one line per note and is empty without notes", () => {
    const claude = {
      project: "/r/app",
      dir: "/c",
      exists: true,
      index: [{ title: "B", file: "b.md", hook: "from index" }],
      notes: [
        {
          file: "a.md",
          name: "a",
          description: "desc",
          type: "user" as const,
          body: "secret body",
          modified: null,
        },
        {
          file: "b.md",
          name: "b",
          description: "",
          type: null,
          body: "",
          modified: null,
        },
      ],
    };
    expect(renderClaudeNotes(claude)).toBe(
      [
        "### Claude notes (read-only, the human's Claude Code memory for this project)",
        'Read one with recall(scope: "claude", topic: <file>); you cannot change them.',
        "- `a.md` (user): desc",
        "- `b.md`: from index",
      ].join("\n"),
    );
    expect(renderClaudeNotes({ ...claude, notes: [] })).toBe("");
  });

  it("renderClaudeNotes counts the notes over the limit", () => {
    const notes = Array.from({ length: CLAUDE_MAX + 2 }, (_, i) => ({
      file: `${i}.md`,
      name: `${i}`,
      description: "",
      type: null,
      body: "",
      modified: null,
    }));
    const out = renderClaudeNotes({
      project: "/r/app",
      dir: "/c",
      exists: true,
      index: [],
      notes,
    });
    expect(out.split("\n")).toHaveLength(CLAUDE_MAX + 3);
    expect(out).toMatch(/\n…and 2 more$/);
  });
});
