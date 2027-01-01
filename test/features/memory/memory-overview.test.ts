import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  groupOverview,
  overviewRepos,
} from "../../../src/features/memory/domain/model/memory-overview.ts";

const topic = {
  name: "pipeline",
  description: "about pipeline",
  always: false,
  modified: null,
  readOnly: false,
  notes: ["n"],
};
const claude = (project: string, exists: boolean, noted = exists) => ({
  project,
  dir: "/c",
  exists,
  index: noted ? [{ title: "T", file: "t.md", hook: "" }] : [],
  notes: [],
});
const base = { root: "/m", claudeDir: "/c" };
const read = (paths: string[], of = (repo: string) => claude(repo, false)) =>
  new Map(paths.map((p) => [resolve(p), of(resolve(p))]));

describe("memory-overview", () => {
  it("overviewRepos lists the agents' project paths then the repos, each resolved and once", () => {
    const view = (id: string, paths: (string | null)[]) => ({
      id,
      view: {
        dir: `/m/${id}`,
        role: [],
        projects: paths.map((path, i) => ({
          key: `k${i}`,
          path,
          topics: [],
        })),
      },
    });
    const agents = [
      view("coder", ["/r/b", null, "/r/a/"]),
      view("lead", ["/r/b"]),
    ];
    expect(overviewRepos(agents, ["/r/c/../c", "/r/a"])).toEqual(
      ["/r/b", "/r/a", "/r/c"].map((p) => resolve(p)),
    );
  });

  it("groupOverview lists agents with role topics and groups projects by repo path", () => {
    const project = (key: string) => ({
      key,
      path: "/r/app",
      topics: [topic],
    });
    const out = groupOverview({
      ...base,
      agents: [
        {
          id: "coder",
          view: { dir: "/m/coder", role: [topic], projects: [project("app")] },
        },
        {
          id: "lead",
          view: {
            dir: "/m/lead",
            role: [],
            projects: [project("app-1a2b3c")],
          },
        },
      ],
      repos: ["/r/app"],
      claude: read(["/r/app"]),
    });
    expect(out).toEqual({
      root: "/m",
      claudeDir: "/c",
      roles: [{ agent: "coder", topics: [topic] }],
      projects: [
        {
          path: resolve("/r/app"),
          key: "app",
          agents: [
            { agent: "coder", key: "app", topics: [topic] },
            { agent: "lead", key: "app-1a2b3c", topics: [topic] },
          ],
          claude: null,
        },
      ],
    });
  });

  it("groupOverview sorts projects by path, folders without a path last", () => {
    const out = groupOverview({
      ...base,
      agents: [
        {
          id: "coder",
          view: {
            dir: "/m/coder",
            role: [],
            projects: [
              { key: "aaa", path: null, topics: [topic] },
              { key: "z", path: "/r/z", topics: [topic] },
              { key: "b", path: "/r/b", topics: [topic] },
            ],
          },
        },
      ],
      repos: [],
      // A path whose notes were not read has none.
      claude: read(["/r/b"]),
    });
    expect(out.projects.map((p) => [p.path, p.key, p.claude])).toEqual([
      [resolve("/r/b"), "b", null],
      [resolve("/r/z"), "z", null],
      [null, "aaa", null],
    ]);
  });

  it("groupOverview keeps a repo with only Claude notes and leaves out one with nothing", () => {
    const out = groupOverview({
      ...base,
      agents: [],
      repos: ["/r/noted", "/r/empty", "/r/none"],
      claude: read(["/r/noted", "/r/empty", "/r/none"], (repo) =>
        claude(repo, !repo.endsWith("none"), repo.endsWith("noted")),
      ),
    });
    expect(out.projects).toEqual([
      {
        path: resolve("/r/noted"),
        key: "noted",
        agents: [],
        claude: claude(resolve("/r/noted"), true),
      },
    ]);
  });
});
