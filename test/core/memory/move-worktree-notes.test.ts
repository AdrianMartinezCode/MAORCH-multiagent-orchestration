// `memory move-worktrees` moves the project notes kept under a git worktree's
// path into the main repo's folder of the same agent.
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MEMORY_CLI } from "../../../src/features/memory/adapters/in/cli/memory.commands.ts";
import { moveWorktreeNotesCli } from "../../../src/features/memory/adapters/in/cli/move-worktree-notes.cli.ts";
import { FsMemoryFolderRepository } from "../../../src/features/memory/adapters/out/fs/fs-memory-folder.repository.ts";
import { FsTopicRepository } from "../../../src/features/memory/adapters/out/fs/fs-topic.repository.ts";
import { GitProjectRepoReader } from "../../../src/features/memory/adapters/out/git/git-project-repo.reader.ts";
import { MoveWorktreeNotesCommand } from "../../../src/features/memory/commands/move-worktree-notes/move-worktree-notes.command.ts";
import { MoveWorktreeNotesUseCase } from "../../../src/features/memory/commands/move-worktree-notes/move-worktree-notes.use-case.ts";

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
let repo: string;
let worktree: string;
let memoryRoot: string;
let backupDir: string;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "memory-move-")));
  repo = initRepo(join(dir, "app"));
  worktree = addWorktree(repo, join(dir, "feature-tree"), "feature");
  memoryRoot = folder(join(dir, "memory-root"));
  backupDir = join(dir, "backup");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const agentDir = (agent = "alice") => join(memoryRoot, agent);
const projectDir = (key: string, agent = "alice") =>
  join(agentDir(agent), "projects", key);
const targetKey = (path = repo, agent = "alice") =>
  new FsTopicRepository().projectKey(agentDir(agent), path);

type Fixture = { description?: string; always?: boolean; modified?: string };

const topicText = (notes: string[], f: Fixture = {}) =>
  `---\ndescription: ${f.description ?? "d"}\n${f.always ? "load: always\n" : ""}` +
  `modified: ${f.modified ?? "2026-01-02T00:00:00.000Z"}\n---\n` +
  notes.map((n) => `- ${n}\n`).join("");

const addTopic = (at: string, name: string, notes: string[], f?: Fixture) =>
  writeFileSync(join(folder(at), `${name}.md`), topicText(notes, f));

/** A project folder of an agent: its `.path` file and one file per topic. */
const project = (
  key: string,
  path: string,
  topics: Record<string, string[]> = {},
  agent = "alice",
) => {
  const at = folder(projectDir(key, agent));
  writeFileSync(join(at, ".path"), `${path}\n`);
  for (const [name, notes] of Object.entries(topics)) addTopic(at, name, notes);
  return at;
};

const target = (topics: Record<string, string[]> = {}, agent = "alice") =>
  project(targetKey(repo, agent), repo, topics, agent);

const read = (at: string, name: string) =>
  new FsTopicRepository().readTopic(at, name);

const useCase = (topics = new FsTopicRepository()) =>
  new MoveWorktreeNotesUseCase(
    topics,
    new FsMemoryFolderRepository(),
    new GitProjectRepoReader(),
    { now: () => Date.parse("2026-06-01T00:00:00.000Z") },
  );

type Options = {
  dryRun?: boolean;
  agent?: string;
  only?: string[];
  skip?: string[];
};

const move = async (options: Options = {}, topics?: FsTopicRepository) =>
  await useCase(topics).execute(
    new MoveWorktreeNotesCommand(memoryRoot, {
      dryRun: false,
      backupDir,
      only: [],
      skip: [],
      ...options,
    }),
  );

describe("memory move-worktrees", () => {
  it("writes nothing on a dry run and reports the move as planned", async () => {
    const to = target({ style: ["kept"] });
    const from = project("feature-tree", worktree, { style: ["moved"] });

    const result = await move({ dryRun: true });

    expect(result.moves[0]?.sources[0]?.outcome).toBe("planned");
    expect(existsSync(backupDir)).toBe(false);
    expect(readFileSync(join(to, "style.md"), "utf8")).toBe(
      topicText(["kept"]),
    );
    expect(readFileSync(join(from, "style.md"), "utf8")).toBe(
      topicText(["moved"]),
    );
  });

  it("merges same-named topics into the main folder and backs both up", async () => {
    const key = targetKey();
    const to = target();
    addTopic(to, "style", ["one <!-- msg:m1 -->"], { description: "main" });
    const from = project("feature-tree", worktree);
    const later = "2026-03-04T00:00:00.000Z";
    addTopic(from, "style", ["two <!-- msg:m2 -->"], {
      description: "tree",
      always: true,
      modified: later,
    });

    const result = await move();

    expect(read(to, "style")).toEqual({
      name: "style",
      description: "main",
      always: true,
      modified: later,
      notes: ["one <!-- msg:m1 -->", "two <!-- msg:m2 -->"],
    });
    expect(result.moves).toMatchObject([
      {
        agent: "alice",
        targetKey: key,
        sources: [
          {
            key: "feature-tree",
            path: worktree,
            topics: [{ name: "style", notes: 1 }],
            outcome: "moved",
          },
        ],
        topics: [
          {
            name: "style",
            before: 1,
            after: 2,
            from: ["feature-tree"],
            overflowOf: null,
            droppedDescriptions: ["tree"],
          },
        ],
      },
    ]);
    expect(existsSync(from)).toBe(false);
    const backup = join(backupDir, "alice", "projects");
    expect(read(join(backup, "feature-tree"), "style")?.notes).toEqual([
      "two <!-- msg:m2 -->",
    ]);
    expect(read(join(backup, key), "style")?.notes).toEqual([
      "one <!-- msg:m1 -->",
    ]);
  });

  it("writes identical lines once and keeps notes with different msg tags", async () => {
    const to = target({
      style: ["same", "plain", "tagged <!-- msg:m1 -->"],
    });
    project("feature-tree", worktree, {
      style: ["same", "plain <!-- msg:m2 -->", "tagged <!-- msg:m3 -->"],
    });

    await move();

    expect([...(read(to, "style")?.notes ?? [])].sort()).toEqual([
      "plain <!-- msg:m2 -->",
      "same",
      "tagged <!-- msg:m1 -->",
      "tagged <!-- msg:m3 -->",
    ]);
  });

  it("overflows the notes past 30 into a second topic", async () => {
    const notes = Array.from({ length: 35 }, (_, i) => `note ${i}`);
    const to = target({ style: notes.slice(0, 20) });
    project("feature-tree", worktree, { style: notes.slice(20) });

    const result = await move();

    expect(read(to, "style")?.notes).toEqual(notes.slice(0, 30));
    expect(read(to, "style-2")?.notes).toEqual(notes.slice(30));
    expect(read(to, "style-2")?.description).toBe("d");
    expect(
      result.moves[0]?.topics.find((t) => t.name === "style-2")?.overflowOf,
    ).toBe("style");
  });

  it.each([".claude/worktrees/x", "data/worktrees/y"])(
    "moves the notes of a missing worktree at <repo>/%s",
    async (sub) => {
      const from = project("gone", join(repo, sub), { style: ["moved"] });

      await move();

      expect(existsSync(from)).toBe(false);
      expect(read(projectDir(targetKey()), "style")?.notes).toEqual(["moved"]);
    },
  );

  it("skips a missing worktree path under a plain folder", async () => {
    const path = join(folder(join(dir, "plain")), ".claude/worktrees/x");
    const from = project("gone", path, { style: ["stays"] });

    const result = await move();

    expect(result.skipped).toMatchObject([
      { agent: "alice", key: "gone", path },
    ]);
    expect(result.moves).toEqual([]);
    expect(read(from, "style")?.notes).toEqual(["stays"]);
  });

  it.each([
    ["an existing", false],
    ["a gone", true],
  ])("skips %s worktree of an eval trial repo", async (_, gone) => {
    const trial = initRepo(join(dir, "data/evals/workspaces/e_1/case-1"));
    const tree = addWorktree(trial, join(trial, "data/worktrees/x"), "x");
    if (gone) rmSync(tree, { recursive: true, force: true });
    const from = project("x", tree, { style: ["stays"] });

    const result = await move();

    expect(result.skipped).toMatchObject([
      {
        agent: "alice",
        key: "x",
        path: tree,
        reason: expect.stringContaining("keeps no project memory"),
      },
    ]);
    expect(result.moves).toEqual([]);
    expect(readdirSync(join(agentDir(), "projects"))).toEqual(["x"]);
    expect(readFileSync(join(from, "style.md"), "utf8")).toBe(
      topicText(["stays"]),
    );
  });

  it("does not move a separate repo nested under the worktrees folder", async () => {
    const nested = initRepo(join(repo, ".claude/worktrees/z"));
    const from = project("z", nested, { style: ["stays"] });

    const result = await move();

    expect(result.moves).toEqual([]);
    expect(read(from, "style")?.notes).toEqual(["stays"]);
  });

  it("keeps the source when the written notes do not match", async () => {
    class LosingTopics extends FsTopicRepository {
      override writeTopic(
        ...[at, topic, now]: Parameters<FsTopicRepository["writeTopic"]>
      ) {
        super.writeTopic(
          at,
          { ...topic, notes: topic.notes.slice(0, -1) },
          now,
        );
      }
    }
    target({ style: ["one"] });
    const from = project("feature-tree", worktree, { style: ["two", "three"] });

    const result = await move({}, new LosingTopics());

    expect(result.moves[0]?.sources[0]?.outcome).toBe("kept");
    expect(read(from, "style")?.notes).toEqual(["two", "three"]);
  });

  it("leaves a source holding a line that is not a note on disk", async () => {
    const from = project("feature-tree", worktree);
    const text = `${topicText(["one"])}some plain prose\n`;
    writeFileSync(join(from, "style.md"), text);

    const result = await move();

    expect(readFileSync(join(from, "style.md"), "utf8")).toBe(text);
    const sources = result.moves.flatMap((m) => m.sources);
    expect(sources.filter((s) => s.outcome === "moved")).toEqual([]);
  });

  describe("selectors", () => {
    let first: string;
    let second: string;
    let bobs: string;
    let otherTree: string;

    beforeEach(() => {
      otherTree = addWorktree(repo, join(dir, "other-tree"), "other");
      first = project("feature-tree", worktree, { style: ["a"] });
      second = project("other-tree", otherTree, { style: ["b"] });
      bobs = project("feature-tree", worktree, { style: ["c"] }, "bob");
    });
    const left = () => [first, second, bobs].map((at) => existsSync(at));

    it.each([
      ["an agent id", () => "bob", [true, true, false]],
      ["a folder key", () => "feature-tree", [false, true, false]],
      ["an agent and key", () => "alice/feature-tree", [false, true, true]],
      ["a worktree path", () => otherTree, [true, false, true]],
    ])("moves only what %s selects", async (_, selector, expected) => {
      await move({ only: [selector()] });

      expect(left()).toEqual(expected);
    });

    it("leaves what skip selects", async () => {
      await move({ skip: ["alice/feature-tree", otherTree] });

      expect(left()).toEqual([true, true, false]);
    });

    it("moves only the given agent's folders", async () => {
      await move({ agent: "bob" });

      expect(left()).toEqual([true, true, false]);
    });

    it.each([
      ["only", { only: ["nothing"] }],
      ["skip", { skip: ["nothing"] }],
      ["agent", { agent: "nobody" }],
    ])("throws before writing when %s matches nothing", async (_, options) => {
      await expect(move(options)).rejects.toThrow();

      expect(left()).toEqual([true, true, true]);
      expect(existsSync(backupDir)).toBe(false);
    });
  });

  it("finds nothing to move on a second run", async () => {
    project("feature-tree", worktree, { style: ["one"] });
    await move();

    expect((await move()).moves).toEqual([]);
  });

  it("resolves the repo to all notes when a worktree folder holds its key", async () => {
    const key = targetKey();
    const namesake = addWorktree(repo, join(dir, "elsewhere/app"), "namesake");
    project(key, namesake, { style: ["from namesake"] });
    project("feature-tree", worktree, { style: ["from feature"] });

    await move();

    const resolved = projectDir(targetKey());
    expect([...(read(resolved, "style")?.notes ?? [])].sort()).toEqual([
      "from feature",
      "from namesake",
    ]);
    expect(readdirSync(join(agentDir(), "projects"))).toEqual([targetKey()]);
  });

  it("keeps the repo's hex key when another repo's worktree frees the plain one", async () => {
    const other = initRepo(join(dir, "x/main"));
    const namesake = addWorktree(other, join(dir, "wt/app"), "b1");
    project("app", namesake, { other: ["from the other repo"] });
    const old = targetKey();
    expect(old).toMatch(/^app-[0-9a-f]{6}$/);
    target({ style: ["own"], build: ["built"] });
    project("feature-tree", worktree, { style: ["from feature"] });

    const result = await move();

    expect(targetKey()).toBe(old);
    const resolved = projectDir(targetKey());
    expect([...(read(resolved, "style")?.notes ?? [])].sort()).toEqual([
      "from feature",
      "own",
    ]);
    expect(read(resolved, "build")?.notes).toEqual(["built"]);
    expect(read(projectDir(targetKey(other)), "other")?.notes).toEqual([
      "from the other repo",
    ]);
    expect(result.moves.find((m) => m.repo === repo)?.targetKey).toBe(old);
  });

  it("moves a worktree source into the repo's hex folder", async () => {
    project("app-abc123", repo, { style: ["kept"] });
    project("feature-tree", worktree, { style: ["moved"] });

    await move();

    expect(
      [...(read(projectDir("app-abc123"), "style")?.notes ?? [])].sort(),
    ).toEqual(["kept", "moved"]);
  });

  const sortedNotes = (key: string) =>
    [...(read(projectDir(key), "style")?.notes ?? [])].sort();

  it("keeps each same-named repo's notes in its own hex folder", async () => {
    const other = initRepo(join(dir, "x/app"));
    project("app", join(dir, "nowhere/app"));
    const keys = new Map([repo, other].map((r) => [r, targetKey(r)]));
    rmSync(projectDir("app"), { recursive: true });
    const [earlier, later] = [repo, other].sort((a, b) =>
      (keys.get(a) as string) < (keys.get(b) as string) ? -1 : 1,
    ) as [string, string];
    project(keys.get(earlier) as string, earlier, { style: ["theirs"] });
    project(keys.get(later) as string, later, { style: ["own"] });
    const tree = addWorktree(later, join(dir, "moved-tree"), "moved");
    project("moved-tree", tree, { style: ["moved"] });

    await move();

    expect(sortedNotes(targetKey(later))).toEqual(["moved", "own"]);
    expect(sortedNotes(targetKey(earlier))).toEqual(["theirs"]);
  });

  it("reads every note after another group frees the plain name", async () => {
    const other = initRepo(join(dir, "x/main"));
    const namesake = addWorktree(other, join(dir, "wt/app"), "b1");
    project("app", namesake, { other: ["from the other repo"] });
    project(targetKey(), repo, { style: ["own"], build: ["built"] });
    project("feature-tree", worktree, { style: ["moved"] });

    const dry = await move({ dryRun: true });
    await move();

    expect(targetKey()).toBe(dry.moves.find((m) => m.repo === repo)?.targetKey);
    const topics = new FsTopicRepository();
    const read = topics.listTopics(
      topics.scopeDir(agentDir(), repo, "project"),
    );
    expect(
      Object.fromEntries(read.map((t) => [t.name, [...t.notes].sort()])),
    ).toEqual({ build: ["built"], style: ["moved", "own"] });
  });

  it("finds the repo's hex folder once the plain name is free", () => {
    project("app", join(dir, "nowhere/app"));
    project("app-abc123", repo);
    rmSync(projectDir("app"), { recursive: true });

    expect(targetKey()).toBe("app-abc123");
  });

  it("gives two same-named repos without a folder different keys", async () => {
    const other = initRepo(join(dir, "x/app"));
    const tree = addWorktree(other, join(dir, "other-tree"), "other");
    project("feature-tree", worktree, { style: ["of app"] });
    project("other-tree", tree, { style: ["of other"] });
    const keys = (plan: Awaited<ReturnType<typeof move>>) =>
      Object.fromEntries(plan.moves.map((m) => [m.repo, m.targetKey]));

    const dry = await move({ dryRun: true });
    const live = await move();

    expect(keys(dry)[repo]).not.toBe(keys(dry)[other]);
    expect(keys(live)).toEqual(keys(dry));
    expect(live.moves.flatMap((m) => m.sources).map((s) => s.outcome)).toEqual([
      "moved",
      "moved",
    ]);
  });

  /** A move during which `change` happens after the plan, at the first copy. */
  const moveWithChange = async (change: () => void) => {
    class ChangingFolders extends FsMemoryFolderRepository {
      private changed = false;
      override copy(from: string, to: string) {
        super.copy(from, to);
        if (this.changed) return;
        this.changed = true;
        change();
      }
    }
    return await new MoveWorktreeNotesUseCase(
      new FsTopicRepository(),
      new ChangingFolders(),
      new GitProjectRepoReader(),
      { now: () => Date.parse("2026-06-01T00:00:00.000Z") },
    ).execute(
      new MoveWorktreeNotesCommand(memoryRoot, {
        dryRun: false,
        backupDir,
        only: [],
        skip: [],
      }),
    );
  };

  it.each(["- late", "some prose"])(
    "writes nothing when '%s' was added to the target after the plan",
    async (line) => {
      const to = target({ style: ["own"] });
      const from = project("feature-tree", worktree, { style: ["moved"] });

      const result = await moveWithChange(() =>
        appendFileSync(join(to, "style.md"), `${line}\n`),
      );

      expect(result.moves[0]?.sources[0]).toMatchObject({
        outcome: "kept",
        reason: expect.any(String),
      });
      expect(readFileSync(join(to, "style.md"), "utf8")).toBe(
        `${topicText(["own"])}${line}\n`,
      );
      expect(read(from, "style")?.notes).toEqual(["moved"]);
    },
  );

  it("writes where the dry run said when an earlier move frees the plain name", async () => {
    const other = initRepo(join(dir, "x/main"));
    const namesake = addWorktree(other, join(dir, "wt/app"), "b1");
    project("app", namesake, { other: ["from the other repo"] });
    project("feature-tree", worktree, { style: ["moved"] });

    const dry = await move({ dryRun: true });
    const live = await move();

    const planned = dry.moves.find((m) => m.repo === repo)?.targetKey;
    expect(planned).toMatch(/^app-[0-9a-f]{6}$/);
    expect(live.moves.find((m) => m.repo === repo)?.targetKey).toBe(planned);
    expect(read(projectDir(planned as string), "style")?.notes).toEqual([
      "moved",
    ]);
  });

  it("writes nothing when the repo's key changed after the plan", async () => {
    const to = project("app-abc123", repo, { style: ["own"] });
    const from = project("feature-tree", worktree, { style: ["moved"] });

    const result = await moveWithChange(() => {
      project("app", repo);
    });

    expect(result.moves[0]?.sources[0]).toMatchObject({
      outcome: "kept",
      reason: expect.any(String),
    });
    expect(read(to, "style")?.notes).toEqual(["own"]);
    expect(read(from, "style")?.notes).toEqual(["moved"]);
    expect(existsSync(join(projectDir("app"), "style.md"))).toBe(false);
  });

  it("reports a second folder of the same repo as skipped", async () => {
    const plain = project("app", repo, { style: ["read"] });
    const extra = project("app-abc123", repo, { style: ["unread"] });

    const result = await move({ dryRun: true });

    expect(result.skipped).toEqual([
      {
        agent: "alice",
        key: "app-abc123",
        path: repo,
        reason: expect.any(String),
      },
    ]);
    expect(read(plain, "style")?.notes).toEqual(["read"]);
    expect(read(extra, "style")?.notes).toEqual(["unread"]);
  });

  it("counts role and project topics in the index", async () => {
    const topics = (prefix: string, count: number) =>
      Object.fromEntries(
        Array.from({ length: count }, (_, i) => [`${prefix}-${i}`, ["n"]]),
      );
    for (let i = 0; i < 25; i++) {
      addTopic(join(agentDir(), "role"), `role-${i}`, ["n"]);
    }
    target(topics("main", 10));
    project("feature-tree", worktree, topics("tree", 10));

    const result = await move();

    expect(result.moves[0]?.index).toBe(45);
  });

  it("passes the command line flags to the move", () => {
    const from = project("feature-tree", worktree, { style: ["a"] });
    const otherTree = addWorktree(repo, join(dir, "other-tree"), "other");
    const held = project("other-tree", otherTree, { style: ["b"] });
    const run = (flags: Record<string, string | boolean | string[]>) =>
      MEMORY_CLI.run(
        {
          out: () => {},
          flags: { memory: memoryRoot, ...flags },
          features: {
            memory: {
              moveWorktreeNotes: useCase(),
              listNoteChanges: { execute: () => [] },
            },
          },
        } as never,
        ["move-worktrees"],
      );

    run({ "dry-run": true });
    expect([existsSync(from), existsSync(held)]).toEqual([true, true]);
    run({ skip: ["other-tree"] });

    expect([existsSync(from), existsSync(held)]).toEqual([false, true]);
  });

  it("prints a dry run of one merge", async () => {
    target({ style: ["one"] });
    project("feature-tree", worktree, { style: ["two"] });
    const lines: string[] = [];
    const ctx = {
      out: (l: string) => lines.push(l),
      features: {
        memory: {
          moveWorktreeNotes: useCase(),
          listNoteChanges: { execute: () => [] },
        },
      },
    } as never;

    await moveWorktreeNotesCli(ctx, memoryRoot, {
      dryRun: true,
      only: [],
      skip: [],
    });

    const output = lines.join("\n").replaceAll(dir, "<tmp>");
    expect(output).toMatchInlineSnapshot(`
      "alice: into projects/app (<tmp>/app)
        from projects/feature-tree (<tmp>/feature-tree)
          topics: style 1
        topic style: 1 -> 2 notes, merged, from feature-tree
      dry run: nothing was written"
    `);
  });

  it("prints overflow, the index limit, held folders and waiting changes", () => {
    const names = Array.from({ length: 40 }, (_, i) => `t-${i}`);
    target(Object.fromEntries(names.map((n) => [n, ["n"]])));
    const notes = Array.from({ length: 32 }, (_, i) => `note ${i}`);
    project("feature-tree", worktree, { style: notes });
    project("gone", join(dir, "nowhere/x"), { style: ["stays"] });
    const held = addWorktree(repo, join(dir, "held-tree"), "held");
    project("held-tree", held, { style: ["unmerged"] });
    const lines: string[] = [];
    const ctx = {
      out: (l: string) => lines.push(l),
      features: {
        memory: {
          moveWorktreeNotes: useCase(),
          listNoteChanges: {
            execute: () => [{ agent: "alice", projectKey: "feature-tree" }],
          },
        },
      },
    } as never;

    moveWorktreeNotesCli(ctx, memoryRoot, {
      dryRun: true,
      only: [],
      skip: ["held-tree"],
    });

    const output = lines.join("\n").replaceAll(dir, "<tmp>");
    expect(output).toMatchInlineSnapshot(`
      "alice: into projects/app (<tmp>/app)
        from projects/feature-tree (<tmp>/feature-tree)
          topics: style 32
        topic style: 0 -> 30 notes, new, from feature-tree
        topic style-2: 0 -> 2 notes, overflow of 'style' (a topic holds 30), from feature-tree
        OVER 40: the prompt would list 42 topics (role and project); 2 would not be shown
      skipped alice/gone (<tmp>/nowhere/x): missing on disk and not a worktrees path
      skipped alice/held-tree (<tmp>/held-tree): held back by --skip
      1 waiting change on these notes: a moved note has a new id, so confirm will mark the change stale; propose it again
      dry run: nothing was written"
    `);
  });

  const runCli = (
    dryRun: boolean,
    changes: { agent: string; projectKey: string }[] = [],
  ) => {
    const lines: string[] = [];
    const ctx = {
      out: (l: string) => lines.push(l),
      features: {
        memory: {
          moveWorktreeNotes: useCase(),
          listNoteChanges: { execute: () => changes },
        },
      },
    } as never;
    moveWorktreeNotesCli(ctx, memoryRoot, { dryRun, only: [], skip: [] });
    return lines.join("\n");
  };

  it("moves same-named removed worktrees of two repos to their own repo", async () => {
    const other = initRepo(join(dir, "x/main"));
    project("x", join(repo, ".claude/worktrees/x"), { style: ["of app"] });
    project("x-abc123", join(other, "data/worktrees/x"), {
      style: ["of other"],
    });

    const result = await move();

    expect(
      result.moves.flatMap((m) => m.sources).map((s) => s.outcome),
    ).toEqual(["moved", "moved"]);
    expect(readdirSync(join(agentDir(), "projects")).sort()).toEqual(
      [targetKey(), targetKey(other)].sort(),
    );
  });

  it("skips a source when the repo's topic it joins holds a prose line", async () => {
    const to = target();
    const text = `${topicText(["own"])}some prose\n`;
    writeFileSync(join(to, "style.md"), text);
    const from = project("feature-tree", worktree, { style: ["moved"] });

    const result = await move();

    expect(readFileSync(join(to, "style.md"), "utf8")).toBe(text);
    expect(existsSync(from)).toBe(true);
    expect(result.skipped).toMatchObject([
      { agent: "alice", key: "feature-tree" },
    ]);
  });

  it("keeps the source when a note is saved to it after the plan", async () => {
    const from = project("feature-tree", worktree, { style: ["early"] });
    class LateTopics extends FsTopicRepository {
      private saved = false;
      override writeTopic(
        ...args: Parameters<FsTopicRepository["writeTopic"]>
      ) {
        super.writeTopic(...args);
        if (this.saved) return;
        this.saved = true;
        appendFileSync(join(from, "style.md"), "- late\n");
      }
    }

    const result = await move({}, new LateTopics());

    expect(result.moves[0]?.sources[0]?.outcome).toBe("kept");
    expect(read(from, "style")?.notes).toEqual(["early", "late"]);
  });

  it("marks a source whose worktree is gone", async () => {
    project("lead", join(repo, "data/worktrees/lead@task@t_1"), {
      style: ["a"],
    });
    project("feature-tree", worktree, { style: ["b"] }, "bob");

    const gone = await move({ dryRun: true, agent: "alice" });
    const present = await move({ dryRun: true, agent: "bob" });

    expect(gone.moves[0]?.sources[0]).toMatchObject({ gone: true });
    expect(present.moves[0]?.sources[0]).not.toHaveProperty("gone");
  });

  it("prints that a gone worktree's repo was taken from its path", () => {
    project("lead", join(repo, "data/worktrees/lead@task@t_1"), {
      style: ["a"],
    });

    expect(runCli(true)).toContain("worktree gone, repo taken from its path");
  });

  it("skips a plain folder left at a worktree path", async () => {
    const path = join(repo, ".claude/worktrees/x");
    folder(join(path, "data"));
    const from = project("x", path, { style: ["stays"] });

    const result = await move();

    expect(result.skipped).toMatchObject([{ agent: "alice", key: "x", path }]);
    expect(read(from, "style")?.notes).toEqual(["stays"]);
    expect(existsSync(join(path, "data"))).toBe(true);
    await expect(move({ only: ["x"] })).resolves.toBeDefined();
  });
});
