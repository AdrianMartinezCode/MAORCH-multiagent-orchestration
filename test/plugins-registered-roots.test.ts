// `pnpm cli gate explain` has no server, so it reads the registry itself: the
// same enabled, unbroken plugins `serve` loads, with their trusted hash. Before
// the E6 run it passed no plugin roots, and `gate explain audio.mixer …` said
// "no agent" (docs/research/project-plugins/first-run.md).
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FsPluginEntryRepository } from "../src/features/plugins/adapters/out/fs/fs-plugin-entry.repository.ts";
import type { PluginEntry } from "../src/features/plugins/domain/model/plugin.ts";
import { ListLoadableRootsQuery } from "../src/features/plugins/queries/list-loadable-roots/list-loadable-roots.query.ts";
import { pluginRootModule } from "../src/main/plugin-root.module.ts";
import { pluginRepo, tempHome } from "./plugins-repo.ts";

const registeredRoots = (file: string, serverRoot: string) =>
  pluginRootModule({ file, serverRoot }).listLoadableRoots.execute(
    new ListLoadableRootsQuery(),
  );

const entry = (over: Partial<PluginEntry>): PluginEntry => ({
  id: "audio",
  path: "",
  enabled: true,
  trustedHash: "",
  workspaces: [],
  addedAt: "2026-12-18T00:00:00.000Z",
  ...over,
});

function withRegistry(entries: (repo: string) => PluginEntry[]) {
  const { home, drop } = tempHome();
  const repo = pluginRepo(home);
  const file = join(home, "plugins.json");
  new FsPluginEntryRepository(file).write(entries(repo));
  return { home, repo, file, drop };
}

describe("registeredRoots", () => {
  it("gives the registry's enabled plugins as roots, with their trusted hash", () => {
    const { home, repo, file, drop } = withRegistry((repo) => [
      entry({ path: repo, workspaces: [repo], trustedHash: "abc" }),
    ]);
    try {
      expect(registeredRoots(file, home)).toEqual([
        {
          definitionsDir: join(repo, ".agentbus"),
          repoDir: repo,
          serverRoot: home,
          trustedHash: "abc",
        },
      ]);
    } finally {
      drop();
    }
  });

  it("leaves out disabled plugins and repos that lost their plugin", () => {
    const { home, file, drop } = withRegistry((repo) => [
      entry({ path: repo, enabled: false }),
      entry({ id: "gone", path: join(repo, "..", "no-such-repo") }),
    ]);
    try {
      expect(registeredRoots(file, home)).toEqual([]);
    } finally {
      drop();
    }
  });

  it("gives no roots when there is no registry file", () => {
    const { home, drop } = tempHome();
    try {
      expect(registeredRoots(join(home, "plugins.json"), home)).toEqual([]);
    } finally {
      drop();
    }
  });
});
