// A repo under `evals/workspaces/` is a throwaway eval trial: it has no
// project memory, and neither has a linked worktree of it.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AgentListing } from "../../../src/core/agent/domain/model/agent-listing.ts";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import { AmendMemoryCommand } from "../../../src/features/feedback/commands/amend-memory/amend-memory.command.ts";
import { AmendMemoryUseCase } from "../../../src/features/feedback/commands/amend-memory/amend-memory.use-case.ts";
import { FsTopicRepository } from "../../../src/features/memory/adapters/out/fs/fs-topic.repository.ts";
import { GitProjectRepoReader } from "../../../src/features/memory/adapters/out/git/git-project-repo.reader.ts";
import { ForgetNoteUseCase } from "../../../src/features/memory/commands/forget-note/forget-note.use-case.ts";
import { RememberNoteUseCase } from "../../../src/features/memory/commands/remember-note/remember-note.use-case.ts";
import { NoProjectError } from "../../../src/features/memory/domain/errors/no-project.error.ts";
import { knownRepos } from "../../../src/features/memory/domain/model/memory-import.ts";
import { PROJECT_OFF } from "../../../src/features/memory/domain/model/memory-section.ts";
import { encodeProjectPath } from "../../../src/features/memory/domain/model/personal-notes.ts";
import { ListScopeTopicsQuery } from "../../../src/features/memory/queries/list-scope-topics/list-scope-topics.query.ts";
import { ListScopeTopicsUseCase } from "../../../src/features/memory/queries/list-scope-topics/list-scope-topics.use-case.ts";
import type { TurnContext } from "../../../src/features/types.ts";
import { anAgentSpec } from "../../core/fakes/an-agent-spec.ts";
import {
  clock,
  doneTask,
  FakeFeedbackRepository,
  FakePort,
  taskPorts,
} from "../../core/feedback/fakes.ts";
import { spec } from "../../core/memory/fakes.ts";
import {
  memoryContext,
  memoryOverview,
  readTopic,
  runMemoryTool,
  writeTopic,
} from "../../support/memory.ts";

const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "core.hooksPath=/dev/null",
      ...args,
    ],
    { cwd, stdio: "pipe" },
  );

const initRepo = (path: string) => {
  mkdirSync(path, { recursive: true });
  git(path, "init", "-q");
  git(path, "commit", "-q", "--allow-empty", "-m", "init");
  return path;
};

const addWorktree = (repo: string, path: string, branch: string) => {
  git(repo, "worktree", "add", "-q", path, "-b", branch);
  return path;
};

const folder = (path: string) => {
  mkdirSync(path, { recursive: true });
  return path;
};

let dir: string;
let trial: string;
let trialTree: string;
let memoryRoot: string;
let claudeDir: string;
let previousClaudeDir: string | undefined;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "memory-trial-")));
  trial = initRepo(join(dir, "data", "evals", "workspaces", "e_1", "case-1"));
  trialTree = addWorktree(trial, join(dir, "trial-tree"), "trial-branch");
  memoryRoot = folder(join(dir, "memory-root"));
  claudeDir = folder(join(dir, "claude-config"));
  previousClaudeDir = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = claudeDir;
});
afterEach(() => {
  if (previousClaudeDir === undefined) delete process.env.CLAUDE_CONFIG_DIR;
  else process.env.CLAUDE_CONFIG_DIR = previousClaudeDir;
  rmSync(dir, { recursive: true, force: true });
});

const turnOf = (workspace: string | undefined) => ({
  spec: { id: "coder", ...(workspace && { workspace }) },
  store: { tasks: { ofThread: () => null } as never },
  thread: "t-main",
  memoryRoot,
});

const remember = (workspace: string) =>
  runMemoryTool(
    {
      kind: "remember",
      scope: "project",
      topic: "testing",
      description: "how to test",
      note: "use vitest",
    },
    turnOf(workspace),
  );

const recall = (workspace: string | undefined) =>
  runMemoryTool(
    { kind: "recall", scope: "project", topic: "testing" },
    turnOf(workspace),
  );

const forget = (workspace: string | undefined) =>
  runMemoryTool(
    { kind: "forget", scope: "project", topic: "testing", note: "vitest" },
    turnOf(workspace),
  );

const section = (workspace: string | undefined) =>
  memoryContext(
    {
      id: "coder",
      dir: join(dir, "agents", "coder"),
      ...(workspace && { workspace }),
    } as unknown as AgentSpec,
    {
      store: { tasks: { ofThread: () => null } },
      thread: "t-main",
      memoryRoot,
    } as unknown as TurnContext,
  );

const projectsDir = () => join(memoryRoot, "coder", "projects");

const aTopic = {
  name: "testing",
  description: "how to test",
  always: false,
  modified: null,
  notes: ["use vitest"],
};

/** A project folder written to disk before trial repos lost project memory. */
const oldFolder = (repo: string) => {
  const project = folder(join(projectsDir(), "case-1"));
  writeFileSync(join(project, ".path"), `${repo}\n`);
  writeTopic(project, aTopic);
  return project;
};

const writeClaudeNote = (project: string) => {
  const notes = folder(
    join(claudeDir, "projects", encodeProjectPath(project), "memory"),
  );
  writeFileSync(join(notes, "MEMORY.md"), "- [Tests](tests.md) — run them\n");
  writeFileSync(
    join(notes, "tests.md"),
    "---\nname: tests\ndescription: how to run tests\n---\nRun pnpm test.\n",
  );
};

const overview = (repos: string[]) =>
  memoryOverview({
    root: memoryRoot,
    agents: [{ id: "coder", dir: join(dir, "agents", "coder") }],
    repos,
  });

describe.each([
  ["a trial repo", () => trial],
  ["a linked worktree of a trial repo", () => trialTree],
])("project memory of %s", (_, workspace) => {
  it("refuses to remember, saves nothing and creates no project folder", () => {
    const answer = remember(workspace());
    expect(answer).toMatch(/eval trial/i);
    expect(answer).toMatch(/nothing was saved/i);
    expect(answer).not.toMatch(/role|retry|try again/i);
    expect(existsSync(projectsDir())).toBe(false);
  });

  it("answers recall like a turn without a workspace", () => {
    oldFolder(trial);
    expect(recall(workspace())).toBe(`error: ${new NoProjectError().message}`);
    expect(recall(workspace())).toBe(recall(undefined));
  });

  it("answers forget like a turn without a workspace", () => {
    const old = oldFolder(trial);
    expect(forget(workspace())).toBe(`error: ${new NoProjectError().message}`);
    expect(forget(workspace())).toBe(forget(undefined));
    expect(readTopic(old, "testing")?.notes).toEqual(["use vitest"]);
  });

  it("turns project notes off in the prompt section despite an old folder", () => {
    oldFolder(trial);
    const shown = section(workspace());
    expect(shown).toContain(PROJECT_OFF);
    expect(shown).not.toContain("### Project");
    expect(shown).toBe(section(undefined));
  });

  it("gives a review of the rated agent no project folder and no topics", () => {
    oldFolder(trial);
    const found = new ListScopeTopicsUseCase(
      new FsTopicRepository(new GitProjectRepoReader()),
    ).execute(
      new ListScopeTopicsQuery("coder", memoryRoot, workspace(), "project"),
    );
    expect(found).toEqual({ folder: null, topics: [] });
  });
});

describe("project memory of a repo that only has evals in its path", () => {
  it.each([["evals/app"], ["my-evals/workspaces/app"]])(
    "is kept for %s",
    (path) => {
      const repo = initRepo(join(dir, path));
      expect(remember(repo)).not.toMatch(/^error: /);
      expect(recall(repo)).toContain("- use vitest");
      expect(section(repo)).toContain(`### Project \`app\` (${repo})`);
    },
  );
});

describe("amend_memory on a task in a trial repo", () => {
  const setup = () => {
    const feedback = new FakeFeedbackRepository();
    feedback.seed();
    const task = doneTask({ workspace: trial });
    const topics = new FsTopicRepository(new GitProjectRepoReader());
    const findThreadTask = { execute: () => task };
    const useCase = new AmendMemoryUseCase(
      feedback,
      new FakePort(() => anAgentSpec()),
      taskPorts(task).findTaskChain,
      new RememberNoteUseCase(topics, findThreadTask, clock),
      new ForgetNoteUseCase(topics, findThreadTask, clock),
      clock,
    );
    const amend = (scope: "role" | "project") =>
      useCase.execute(
        new AmendMemoryCommand(
          {
            kind: "amend_memory",
            feedbackId: "fb_00000001",
            op: "remember",
            scope,
            topic: "ci",
            description: "about ci",
            note: "run lint",
          },
          "curator",
          memoryRoot,
        ),
      );
    return { feedback, amend };
  };

  it("refuses a project note and creates no project folder", () => {
    const { feedback, amend } = setup();
    expect(() => amend("project")).toThrow(/eval trial/i);
    expect(existsSync(join(memoryRoot, "worker", "projects"))).toBe(false);
    expect(feedback.get("fb_00000001")?.actions).toEqual([]);
  });

  it("still saves a role note", () => {
    const { amend } = setup();
    expect(amend("role")).toMatchObject({ outcome: "saved", agent: "worker" });
  });
});

describe("memory overview with trial repos", () => {
  it("lists no project for a worktree of a trial repo with Claude notes", () => {
    writeClaudeNote(trial);
    expect(overview([trialTree]).projects).toEqual([]);
  });

  it("lists no project for an old memory folder of a trial repo", () => {
    oldFolder(trial);
    expect(overview([]).projects).toEqual([]);
  });

  it("still lists a normal project and the role topics", () => {
    const repo = initRepo(join(dir, "app"));
    writeClaudeNote(repo);
    writeTopic(join(memoryRoot, "coder", "role"), aTopic);
    oldFolder(trial);
    const { projects, roles } = overview([repo, trial]);
    expect(projects.map((p) => p.path)).toEqual([repo]);
    expect(roles.map((r) => [r.agent, r.topics.map((t) => t.name)])).toEqual([
      ["coder", ["testing"]],
    ]);
  });
});

describe("knownRepos", () => {
  it("leaves trial workspaces out", () => {
    const agent = AgentListing.of(
      { id: "a1", dir: "/agents/a1", memoryRoot: "/mem", pluginId: undefined },
      {
        spec: spec("a1", {
          workspace: "/data/evals/workspaces/e_2/case-1",
        }),
      },
    );
    const tasks = [
      { workspace: "/data/evals/workspaces/e_1/case-1" },
      { workspace: "/work/app" },
    ];
    expect(knownRepos(tasks, [agent])).toEqual(["/work/app"]);
  });
});
