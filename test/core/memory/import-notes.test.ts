import { expect, it } from "vitest";
import { ImportNotesCommand } from "../../../src/features/memory/commands/import-notes/import-notes.command.ts";
import { ImportNotesUseCase } from "../../../src/features/memory/commands/import-notes/import-notes.use-case.ts";
import { ImportShortfallError } from "../../../src/features/memory/domain/errors/import-shortfall.error.ts";
import type { Topic } from "../../../src/features/memory/domain/model/topic.ts";
import { clock, FakeTopics, listing, topic } from "./fakes.ts";

class ImportTopics extends FakeTopics {
  readonly removed: string[] = [];
  lossy = false;
  override writeTopic(dir: string, t: Topic): void {
    if (!this.lossy) super.writeTopic(dir, t);
  }
  readLegacyText(): string {
    return "- one";
  }
  removeLegacy(file: string): void {
    this.removed.push(file);
  }
  projectKey(): string {
    return "k";
  }
}

const setup = () => {
  const topics = new ImportTopics();
  for (const id of ["a1", "p.x"])
    topics.legacy.set(`/agents/${id}`, topic("legacy", ["one"]));
  const useCase = new ImportNotesUseCase(
    topics,
    {
      execute: () => [listing("a1"), listing("p.x", "p"), listing("empty")],
    },
    { execute: () => [] },
    clock,
  );
  const run = (dryRun: boolean, agent?: string) =>
    useCase.execute(
      new ImportNotesCommand("/mem", { dryRun, ...(agent && { agent }) }),
    );
  return { topics, run };
};

it("imports only core agents that have a legacy file", () => {
  const { topics, run } = setup();
  expect(run(false).map((r) => r.agent)).toEqual(["a1"]);
  expect(topics.removed).toHaveLength(1);
});

it("refuses an unknown agent", () => {
  expect(() => setup().run(false, "nobody")).toThrow("no agent 'nobody'");
});

it("writes nothing on a dry run", () => {
  const { topics, run } = setup();
  expect(run(true)).toHaveLength(1);
  expect(topics.written).toEqual([]);
  expect(topics.removed).toEqual([]);
});

it("keeps the file when lines are lost", () => {
  const { topics, run } = setup();
  topics.lossy = true;
  expect(() => run(false)).toThrow(ImportShortfallError);
  expect(topics.removed).toEqual([]);
});
