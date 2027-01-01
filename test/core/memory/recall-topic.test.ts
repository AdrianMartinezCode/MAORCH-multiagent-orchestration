import { describe, expect, it } from "vitest";
import { RecallTopicQuery } from "../../../src/features/memory/queries/recall-topic/recall-topic.query.ts";
import { RecallTopicUseCase } from "../../../src/features/memory/queries/recall-topic/recall-topic.use-case.ts";
import { FakeTopics, noProject, noTask, ROLE, topic, turn } from "./fakes.ts";

const setup = () => {
  const topics = new FakeTopics();
  topics.put(ROLE, topic("ci", ["run lint"]));
  return new RecallTopicUseCase(topics, noTask);
};

describe("RecallTopicUseCase", () => {
  it("returns the topic", () => {
    const result = setup().execute(new RecallTopicQuery(turn, "role", "ci"));
    expect(result).toEqual(topic("ci", ["run lint"]));
  });

  it.each(["db", "Bad Name", "legacy"])("lists the topics for '%s'", (name) => {
    expect(() =>
      setup().execute(new RecallTopicQuery(turn, "role", name)),
    ).toThrow(`no role topic '${name}'; topics: ci`);
  });

  it("refuses project scope without a project", () => {
    expect(() =>
      setup().execute(new RecallTopicQuery(noProject, "project", "ci")),
    ).toThrow(/^this turn has no project/);
  });
});
