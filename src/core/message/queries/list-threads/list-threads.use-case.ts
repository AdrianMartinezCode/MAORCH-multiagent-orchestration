import type { ThreadSummary } from "../../domain/model/thread.ts";
import type { ListThreadsPort } from "../../ports/in/list-threads.port.ts";
import type { ThreadReader } from "../../ports/out/thread.reader.ts";
import type { ListThreadsQuery } from "./list-threads.query.ts";

export class ListThreadsUseCase implements ListThreadsPort {
  constructor(private readonly threads: Pick<ThreadReader, "threads">) {}

  execute({ limit }: ListThreadsQuery): ThreadSummary[] {
    return this.threads.threads(limit);
  }
}
