// A workspace that is the top of a linked git worktree belongs to its repo's
// main worktree: memory's project notes there are the main repo's.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import { FsTopicRepository } from "../../../src/features/memory/adapters/out/fs/fs-topic.repository.ts";
import { GitProjectRepoReader } from "../../../src/features/memory/adapters/out/git/git-project-repo.reader.ts";
import { encodeProjectPath } from "../../../src/features/memory/domain/model/personal-notes.ts";
import { ListScopeTopicsQuery } from "../../../src/features/memory/queries/list-scope-topics/list-scope-topics.query.ts";
import { ListScopeTopicsUseCase } from "../../../src/features/memory/queries/list-scope-topics/list-scope-topics.use-case.ts";
import type { TurnContext } from "../../../src/features/types.ts";
import {
  memoryContext,
  memoryOverview,
  recallClaude,
  runMemoryTool,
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

/** Git's own answer: the first worktree it lists. */
const gitMain = (path: string) =>
  String(git(path, "worktree", "list", "--porcelain"))
    .split("\n")[0]
    ?.replace(/^worktree /, "");

let dir: string;
let repo: string;
let worktree: string;
let memoryRoot: string;
let claudeDir: string;
let previousClaudeDir: string | undefined;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "memory-worktree-")));
  repo = initRepo(join(dir, "app"));
  worktree = addWorktree(repo, join(dir, "feature-tree"), "feature");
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

const turnOf = (workspace: string) => ({
  spec: { id: "coder", workspace },
  store: { tasks: { ofThread: () => null } as never },
  thread: "t-main",
  memoryRoot,
});

const remember = (workspace: string, note: string) =>
  runMemoryTool(
    {
      kind: "remember",
      scope: "project",
      topic: "testing",
      description: "how to test",
      note,
    },
    turnOf(workspace),
  );

const recall = (workspace: string) =>
  runMemoryTool(
    { kind: "recall", scope: "project", topic: "testing" },
    turnOf(workspace),
  );

const forget = (workspace: string, note: string) =>
  runMemoryTool(
    { kind: "forget", scope: "project", topic: "testing", note },
    turnOf(workspace),
  );

const section = (workspace: string, extra: Record<string, string> = {}) =>
  memoryContext(
    {
      id: "coder",
      dir: join(dir, "agents", "coder"),
      workspace,
      ...extra,
    } as unknown as AgentSpec,
    {
      store: { tasks: { ofThread: () => null } },
      thread: "t-main",
      memoryRoot,
    } as unknown as TurnContext,
  );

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

describe("GitProjectRepoReader", () => {
  const projectRepo = (path: string) =>
    new GitProjectRepoReader().projectRepo(path);

  it("resolves a linked worktree outside the repo to the main repo", () => {
    expect(projectRepo(worktree)).toBe(repo);
  });

  it("resolves a worktree under .claude/worktrees to the main repo", () => {
    const nested = addWorktree(
      repo,
      join(repo, ".claude", "worktrees", "x"),
      "x",
    );
    expect(projectRepo(nested)).toBe(repo);
  });

  it("resolves a worktree under data/worktrees to the main repo", () => {
    const nested = addWorktree(
      repo,
      join(repo, "data", "worktrees", "agent@task@t_1"),
      "agent-task",
    );
    expect(projectRepo(nested)).toBe(repo);
  });

  /** A submodule checkout inside the main repo. */
  const addSubmodule = () => {
    const other = initRepo(join(dir, "library"));
    const allowFile = ["-c", "protocol.file.allow=always"];
    git(repo, ...allowFile, "submodule", "add", "-q", other, "sub");
    return join(repo, "sub");
  };

  /** A repo whose `.git` is a file naming a git dir kept elsewhere. */
  const initSplit = () => {
    const split = folder(join(dir, "split"));
    const store = join(folder(join(dir, "store")), "repo.git");
    git(split, "init", "-q", `--separate-git-dir=${store}`);
    git(split, "commit", "-q", "--allow-empty", "-m", "init");
    return split;
  };

  const brokenGitFile = () => {
    const broken = folder(join(dir, "broken"));
    writeFileSync(join(broken, ".git"), `gitdir: ${join(dir, "no-gitdir")}\n`);
    return broken;
  };

  /** Rewrites the worktree's `.git` file to name its gitdir relatively. */
  const makeGitdirRelative = () => {
    const gitDir = join(repo, ".git", "worktrees", "feature-tree");
    writeFileSync(
      join(worktree, ".git"),
      `gitdir: ${relative(worktree, gitDir)}\n`,
    );
  };

  /** The answer for `path`, and the git processes it took. */
  const traced = (path: string) => {
    const trace = join(dir, "git-trace.log");
    const previousTrace = process.env.GIT_TRACE2;
    // Trace2 logs a process even when git dies before running the command.
    process.env.GIT_TRACE2 = trace;
    let answer: string;
    try {
      answer = projectRepo(path);
    } finally {
      if (previousTrace === undefined) delete process.env.GIT_TRACE2;
      else process.env.GIT_TRACE2 = previousTrace;
    }
    const log = existsSync(trace) ? readFileSync(trace, "utf8") : "";
    // One `start` line per git process.
    return { answer, commands: log.match(/\bstart .*/g) ?? [] };
  };

  it("keeps the main repo as it is", () => {
    expect(projectRepo(repo)).toBe(repo);
  });

  it("keeps a separate repo nested inside the main repo", () => {
    const nested = initRepo(join(repo, "data", "evals", "workspaces", "w"));
    expect(projectRepo(nested)).toBe(nested);
  });

  it("keeps a subfolder of the repo or of a worktree", () => {
    const inRepo = folder(join(repo, "packages", "web"));
    const inWorktree = folder(join(worktree, "packages", "web"));
    expect(projectRepo(inRepo)).toBe(inRepo);
    expect(projectRepo(inWorktree)).toBe(inWorktree);
  });

  it("keeps a folder outside git", () => {
    const plain = folder(join(dir, "plain"));
    expect(projectRepo(plain)).toBe(plain);
  });

  it("keeps the path of a worktree whose folder is gone", () => {
    const gone = addWorktree(
      repo,
      join(repo, ".claude", "worktrees", "gone"),
      "gone",
    );
    rmSync(gone, { recursive: true, force: true });
    const never = join(dir, "never", "there");
    expect(projectRepo(gone)).toBe(gone);
    expect(projectRepo(never)).toBe(never);
  });

  it("keeps a folder whose .git file names a missing gitdir", () => {
    const broken = brokenGitFile();
    expect(projectRepo(broken)).toBe(broken);
  });

  it.each([
    ["a linked worktree", () => worktree, () => repo],
    ["the main repo", () => repo, () => repo],
    [
      "a plain folder",
      () => folder(join(dir, "plain")),
      () => join(dir, "plain"),
    ],
    ["a submodule checkout", addSubmodule, () => join(repo, "sub")],
    [
      "a worktree of a submodule",
      () => addWorktree(addSubmodule(), join(dir, "sub-tree"), "sub-branch"),
      () => join(dir, "sub-tree"),
    ],
    ["a repo with a separate git dir", initSplit, () => join(dir, "split")],
    [
      "a .git file naming a missing gitdir",
      brokenGitFile,
      () => join(dir, "broken"),
    ],
  ])("starts no git process for %s", (_, make, expected) => {
    const path = make();
    expect(traced(path)).toEqual({ answer: expected(), commands: [] });
  });

  it("resolves a worktree whose .git file has a relative gitdir", () => {
    makeGitdirRelative();
    expect(gitMain(worktree)).toBe(repo);
    expect(projectRepo(worktree)).toBe(repo);
  });

  it.each([
    ["an absolute", () => {}],
    ["a relative", makeGitdirRelative],
  ])("resolves a symlinked worktree with %s gitdir", (_, arrange) => {
    arrange();
    const link = join(folder(join(dir, "links", "deep")), "tree");
    symlinkSync(worktree, link);
    expect(gitMain(link)).toBe(repo);
    expect(projectRepo(link)).toBe(repo);
  });

  it("keeps a worktree of a repo that git refuses to read", () => {
    git(repo, "config", "core.repositoryformatversion", "999");
    expect(() => gitMain(worktree)).toThrow();
    expect(projectRepo(worktree)).toBe(worktree);
  });

  it("keeps a worktree whose gitdir lost its HEAD", () => {
    rmSync(join(repo, ".git", "worktrees", "feature-tree", "HEAD"));
    expect(() => gitMain(worktree)).toThrow();
    expect(projectRepo(worktree)).toBe(worktree);
  });

  it("resolves a worktree with its own per-worktree config as git does", () => {
    git(repo, "config", "extensions.worktreeConfig", "true");
    git(worktree, "config", "--worktree", "core.sparseCheckout", "true");
    expect(gitMain(worktree)).toBe(repo);
    expect(projectRepo(worktree)).toBe(repo);
  });

  it("keeps a worktree of a repo that an included config makes bare", () => {
    const bare = join(dir, "included", ".git");
    git(dir, "clone", "-q", "--bare", repo, bare);
    git(bare, "config", "core.bare", "false");
    git(bare, "config", "include.path", "extra");
    writeFileSync(join(bare, "extra"), "[core]\n\tbare = true\n");
    const tree = addWorktree(bare, join(dir, "included-tree"), "included");
    expect(projectRepo(tree)).toBe(tree);
  });

  it("keeps a worktree of a bare repo whose folder is named .git", () => {
    const bare = join(dir, "holder", ".git");
    git(dir, "clone", "-q", "--bare", repo, bare);
    const tree = addWorktree(bare, join(dir, "bare-tree"), "bare-branch");
    expect(projectRepo(tree)).toBe(tree);
  });

  it("keeps a worktree of a repo with a separate git dir", () => {
    const split = initSplit();
    const tree = addWorktree(split, join(dir, "split-tree"), "split-branch");
    expect(projectRepo(tree)).toBe(tree);
  });

  it("keeps a worktree of a submodule", () => {
    const tree = addWorktree(
      addSubmodule(),
      join(dir, "sub-tree"),
      "sub-branch",
    );
    expect(projectRepo(tree)).toBe(tree);
  });
});

describe("project notes of a worktree", () => {
  it("recalls from the main repo a note remembered in the worktree", () => {
    remember(worktree, "use vitest");
    expect(recall(repo)).toBe(
      "project topic testing: how to test\n- use vitest",
    );
  });

  it("recalls from the worktree a note remembered in the main repo", () => {
    remember(repo, "use vitest");
    expect(recall(worktree)).toBe(
      "project topic testing: how to test\n- use vitest",
    );
  });

  it("forgets the main repo's note from the worktree", () => {
    remember(repo, "use vitest");
    expect(forget(worktree, "vitest")).toBe(
      "removed from project memory, topic testing (0 notes left)",
    );
    expect(recall(repo)).toMatch(/^error: /);
  });

  it("adds no project folder of its own for the worktree", () => {
    remember(repo, "use vitest");
    remember(worktree, "run one file at a time");
    expect(readdirSync(join(memoryRoot, "coder", "projects"))).toEqual(["app"]);
  });

  it("shows the main repo's project notes and path in the prompt section", () => {
    remember(repo, "use vitest");
    const shown = section(worktree);
    expect(shown).toContain(`### Project \`app\` (${repo})`);
    expect(shown).toContain("- `testing` (1 note,");
  });

  it("lists the main repo's topics to a review of the worktree", () => {
    remember(repo, "use vitest");
    const found = new ListScopeTopicsUseCase(new FsTopicRepository()).execute(
      new ListScopeTopicsQuery("coder", memoryRoot, worktree, "project"),
    );
    expect(found.folder).toBe(join(memoryRoot, "coder", "projects", "app"));
    expect(found.topics.map((t) => t.name)).toEqual(["testing"]);
  });

  it.each([
    ["a separate repo nested inside it", (path: string) => initRepo(path)],
    ["a subfolder of it", (path: string) => folder(path)],
  ])("keeps apart the notes of %s", (_, make) => {
    const own = join(repo, "data", "nested", "w");
    folder(dirname(own));
    make(own);
    remember(own, "only here");
    expect(recall(own)).toContain("- only here");
    expect(recall(repo)).toMatch(/^error: /);
  });
});

describe("Claude notes of a worktree", () => {
  it("recalls the main repo's Claude note from the worktree", () => {
    writeClaudeNote(repo);
    expect(recallClaude(worktree, "tests")).toContain("Run pnpm test.");
  });

  it("lists the main repo's Claude notes in the worktree's section", () => {
    writeClaudeNote(repo);
    expect(section(worktree, { claudeMemory: "read" })).toContain(
      "- `tests.md`: how to run tests",
    );
  });
});

describe("memory overview with worktrees", () => {
  it("shows one project for the main repo and its worktree", () => {
    writeClaudeNote(repo);
    const { projects } = overview([repo, worktree]);
    expect(projects.map((p) => p.path)).toEqual([repo]);
  });

  it("groups a worktree workspace alone under the main repo", () => {
    writeClaudeNote(repo);
    const { projects } = overview([worktree]);
    expect(projects.map((p) => p.path)).toEqual([repo]);
    expect(projects[0]?.claude?.notes.map((n) => n.file)).toEqual(["tests.md"]);
  });
});
