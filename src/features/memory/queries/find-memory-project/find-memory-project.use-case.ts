import { memoryProject } from "../../domain/model/memory-project.ts";
import { memoryDir } from "../../domain/model/topic-name.ts";
import type {
  FindMemoryProjectPort,
  MemoryProject,
} from "../../ports/in/find-memory-project.port.ts";
import type { ProjectRepoReader } from "../../ports/out/project-repo.reader.ts";
import type { TopicRepository } from "../../ports/out/topic.repository.ts";
import type { FindMemoryProjectQuery } from "./find-memory-project.query.ts";

export class FindMemoryProjectUseCase implements FindMemoryProjectPort {
  constructor(
    private readonly topics: Pick<TopicRepository, "projectKey">,
    private readonly repos: ProjectRepoReader,
  ) {}

  execute({
    agent,
    workspace,
    memoryRoot,
  }: FindMemoryProjectQuery): MemoryProject | null {
    const dir = memoryDir(memoryRoot, agent);
    return memoryProject(this.repos, this.topics, dir, workspace);
  }
}
