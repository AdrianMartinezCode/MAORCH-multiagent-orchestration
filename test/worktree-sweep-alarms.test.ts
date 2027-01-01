import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { unpublishedNames } from "../src/adapters/out/git/sweep-push-facts.ts";
import { scanOutgoing } from "../src/core/worktree/domain/model/push-scan.ts";

// What must not stop a push of the sweep (docs/plan/worktree-sweep/spec.md).

const open = { isPrivate: false, otherRepos: [] as string[] };

const scan = (line: string) =>
  scanOutgoing(
    [{ sha: "c1", message: "fix: x", paths: ["src/a.ts"], added: [line] }],
    open,
  );

describe("a password in a URL", () => {
  // Built by concatenation, so this file holds no literal secret.
  const password = "Sup3rSecretPw";
  const withUser = (user: string, rest: string) =>
    "https://" + user + ":" + password + "@" + rest;
  const atHost = (rest: string) => "https://user:" + "pw123456" + "@" + rest;
  // A URL whose user info only looks like a local address.
  const trick = "http://localhost:x" + "@evil.com/";

  it.each([
    ["localhost as the user", trick],
    ["127.0.0.1 as the user", "http://127.0.0.1:80" + "@evil.com/"],
    [
      "a sentence about user info",
      "% http://localhost:3000" + "@evil.com/ (user info) is not local.",
    ],
    ["a call in a test", `page("${trick}")`],
    ["a password at example.com", atHost("example.com/x")],
    ["a password under example.org", atHost("api.example.org:8443/x")],
    ["a password at example.net", atHost("example.net")],
    ["a password under .example", atHost("db.example/x")],
    ["a password under .invalid", atHost("host.invalid")],
    [
      "an example URL at the end of a sentence",
      `see ${atHost("example.com")}.`,
    ],
  ])("lets through %s", (_name, line) => {
    expect(scan(line)).toBeNull();
  });

  it.each([
    ["the user localhost and a real password", withUser("localhost", "db.io/")],
    ["the user 127.0.0.1 and a real password", withUser("127.0.0.1", "db.io/")],
    ["the password 80 for another user", "http://admin:80" + "@evil.com/"],
    ["the host localhost", withUser("admin", "localhost/db")],
    ["the host 127.0.0.1", withUser("admin", "127.0.0.1/db")],
    ["a host under evil.com", withUser("admin", "example.com.evil.com/")],
    ["a host ending like example.com", withUser("admin", "notexample.com/")],
    [
      "a second @ before a real host",
      withUser("admin", "example.com@real.host/"),
    ],
    [
      "a second @ after a local-looking user",
      "http://localhost:80" + "@" + password + "@real.host/",
    ],
    [
      "a harmless URL next to a real one",
      `${trick} ${withUser("admin", "real.host/")}`,
    ],
  ])("still stops %s", (_name, line) => {
    const reason = scan(line);
    expect(reason).toEqual(expect.any(String));
    expect(reason).not.toContain(password);
  });
});

describe("unpublishedNames", () => {
  let dir: string;
  let sha: string;

  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: dir,
      stdio: "pipe",
      encoding: "utf8",
    }).trim();

  function commit(file: string, text: string): string {
    writeFileSync(join(dir, file), text);
    git("add", "-A");
    git("commit", "-qm", "work");
    return git("rev-parse", "HEAD");
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "sweep-names-"));
    git("init", "-q", "-b", "main");
    git("config", "user.name", "t");
    git("config", "user.email", "t@t");
    git("config", "commit.gpgsign", "false");
    sha = commit(
      "a.txt",
      "uses acme-billing\nthe Quokka\nmyzebra zebras\nignore .acme-cache\n",
    );
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("drops a name that a file holds", async () => {
    expect(
      await unpublishedNames(dir, sha, ["acme-billing", "acme-orders"]),
    ).toEqual(["acme-orders"]);
  });

  it("drops a name that a file holds in another case", async () => {
    expect(await unpublishedNames(dir, sha, ["quokka"])).toEqual([]);
  });

  it("keeps a name that is only inside a longer word", async () => {
    expect(await unpublishedNames(dir, sha, ["zebra"])).toEqual(["zebra"]);
  });

  it("drops a name with regex characters that a file holds", async () => {
    expect(await unpublishedNames(dir, sha, [".acme-cache"])).toEqual([]);
  });

  it("takes the regex characters of a name literally", async () => {
    const other = commit("a.txt", "see xacme-cache here\n");
    expect(await unpublishedNames(dir, other, [".acme-cache"])).toEqual([
      ".acme-cache",
    ]);
  });

  it("keeps a name that only a later commit holds", async () => {
    commit("b.txt", "uses acme-orders\n");
    expect(await unpublishedNames(dir, sha, ["acme-orders"])).toEqual([
      "acme-orders",
    ]);
  });

  it("keeps every name when the commit is unknown", async () => {
    const names = ["acme-billing", "acme-orders"];
    expect(await unpublishedNames(dir, "0".repeat(40), names)).toEqual(names);
  });
});
