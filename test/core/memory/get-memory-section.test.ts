import { expect, it } from "vitest";
import { GetMemorySectionQuery } from "../../../src/features/memory/queries/get-memory-section/get-memory-section.query.ts";
import { GetMemorySectionUseCase } from "../../../src/features/memory/queries/get-memory-section/get-memory-section.use-case.ts";
import {
  FakePersonalNotes,
  FakeProjectRepos,
  FakeTopics,
  ROLE,
  spec,
  topic,
} from "./fakes.ts";

class SectionTopics extends FakeTopics {
  projectKey(): string {
    return "k";
  }
}

const run = (extra: { workspace?: string; claudeMemory?: string }) => {
  const topics = new SectionTopics();
  topics.put(ROLE, topic("style", ["be short"]));
  const personal = new FakePersonalNotes();
  const agent = { ...spec("a1"), ...extra };
  const out = new GetMemorySectionUseCase(
    topics,
    personal,
    new FakeProjectRepos(),
  ).execute(new GetMemorySectionQuery(agent, { task: null }, "/mem"));
  return { out, asked: personal.asked };
};

it("renders the memory section", () => {
  expect(run({}).out).toMatch(/^## Memory\n/);
});

it("shows claude notes to an agent that reads them in a repo", () => {
  const { out, asked } = run({ workspace: "/repo", claudeMemory: "read" });
  expect(asked).toEqual(["/repo"]);
  expect(out).toContain("style.md");
});

it("hides claude notes without claude_memory read", () => {
  expect(run({ workspace: "/repo" }).asked).toEqual([]);
});

it("hides claude notes without a repo", () => {
  expect(run({ claudeMemory: "read" }).asked).toEqual([]);
});

it("has no project outside a turn, even for an agent with a workspace", () => {
  const personal = new FakePersonalNotes();
  const topics = new SectionTopics();
  topics.put(ROLE, topic("style", ["be short"]));
  const agent = { ...spec("a1"), workspace: "/repo", claudeMemory: "read" };
  new GetMemorySectionUseCase(topics, personal, new FakeProjectRepos()).execute(
    new GetMemorySectionQuery(agent, null, "/mem"),
  );
  expect(personal.asked).toEqual([]);
});
