import { describe, expect, it } from "vitest";
import { ListLoadableRootsQuery } from "../../../src/features/plugins/queries/list-loadable-roots/list-loadable-roots.query.ts";
import { ListLoadableRootsUseCase } from "../../../src/features/plugins/queries/list-loadable-roots/list-loadable-roots.use-case.ts";
import { anEntry, FakeEntries, FakeSource } from "./fakes.ts";

function setup() {
  const source = new FakeSource();
  const useCase = new ListLoadableRootsUseCase(
    new FakeEntries([
      anEntry({ trustedHash: "abc" }),
      anEntry({ id: "off", path: "/home/u/off", enabled: false }),
    ]),
    source,
    "/server",
  );
  const roots = () => useCase.execute(new ListLoadableRootsQuery());
  return { source, roots };
}

describe("ListLoadableRootsUseCase", () => {
  it("gives the roots of enabled plugins with their trusted hash", () => {
    expect(setup().roots()).toEqual([
      {
        definitionsDir: "/home/u/audio/.agentbus",
        repoDir: "/home/u/audio",
        serverRoot: "/server",
        trustedHash: "abc",
      },
    ]);
  });

  it("leaves out a broken plugin", () => {
    const s = setup();
    s.source.found = { repo: true, manifest: false };
    expect(s.roots()).toEqual([]);
  });
});
