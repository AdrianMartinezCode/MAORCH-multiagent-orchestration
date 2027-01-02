// A plugin repo on disk with a JSON shape, a folder, a loop and a broken one.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const md = (head: string, body: string) => `---\n${head}\n---\n${body}\n`;

const agent = (id: string) =>
  md(`id: ${id}\nname: ${id}\ndescription: The ${id}.\nmodel: sonnet`, "Work.");

export const jsonShape = (name: string, agentName = "dev") => ({
  name,
  title: "One step",
  description: "One step of one agent.",
  when_to_use: "Always.",
  not_for: "Never.",
  start: "do",
  nodes: [
    {
      id: "do",
      kind: "agent",
      agent: agentName,
      instructions: "Do it.",
      outcomes: ["done"],
    },
    { id: "end", kind: "end", name: "done", result: "success" },
  ],
  edges: [{ from: "do", to: "end", on: "done" }],
});

export const FILES: Record<string, string> = {
  ".agentbus/plugin.md": md(
    "id: audio\nname: Audio\nversion: 1.0.0",
    "Audio work.",
  ),
  ".agentbus/agents/dev/agent.md": agent("dev"),
  ".agentbus/agents/checker/agent.md": agent("checker"),
  ".agentbus/workflows/one.json": JSON.stringify(jsonShape("one")),
  ".agentbus/workflows/small/WORKFLOW.md": md(
    "name: small\ndescription: Cut and then mix.",
    "Keep the levels.",
  ),
  ".agentbus/workflows/small/cut.md": md(
    "name: cut\ndescription: Cut the take.\norder: 1\ngate: human",
    "Cut the silences.",
  ),
  ".agentbus/workflows/small/mix.md": md(
    "name: mix\ndescription: Mix it.\norder: 2\nagent: dev",
    "Mix the tracks.",
  ),
  ".agentbus/workflows/master/WORKFLOW.md": md(
    "name: master\ndescription: Master until it passes.\nkind: verification-loop\nmax_iterations: 2",
    "",
  ),
  ".agentbus/workflows/master/make.md": md(
    "name: make\ndescription: Make the master.\nrole: maker\nagent: dev",
    "Make the master.",
  ),
  ".agentbus/workflows/master/listen.md": md(
    "name: listen\ndescription: Listen to it.\nrole: verifier\nagent: checker",
    "Listen to the master.",
  ),
  ".agentbus/workflows/broken.json": "{ not json",
};

/** A repo with `FILES`, and `extra` over them. */
export function pluginRepo(
  extra: Record<string, string> = {},
  under: string = tmpdir(),
): string {
  const repo = mkdtempSync(join(under, "plugin-shapes-"));
  write(repo, { ...FILES, ...extra });
  return repo;
}

export function write(repo: string, files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
}

export const rootOf = (repo: string) => ({
  definitionsDir: join(repo, ".agentbus"),
  repoDir: repo,
  serverRoot: repo,
});
