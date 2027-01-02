// Which project a workspace belongs to, as memory keys it: what the project
// notes are kept under, and what a project's workflow shapes are scoped by.
import { keepsNoProject } from "./topic.ts";

export function memoryProject(
  repos: { projectRepo(workspace: string): string | null },
  topics: { projectKey(agentMemDir: string, repo: string): string },
  agentMemDir: string,
  workspace: string,
): { readonly repo: string; readonly key: string } | null {
  const repo = repos.projectRepo(workspace);
  // A repo with no project memory reads as no project.
  if (repo === null || keepsNoProject(repo)) return null;
  return { repo, key: topics.projectKey(agentMemDir, repo) };
}
