import type { Rubric } from "../../../domain/model/rubric.ts";
import type { RubricRepository } from "../../../ports/out/rubric.repository.ts";
import { loadRubrics } from "./rubrics.ts";

export class FsRubricRepository implements RubricRepository {
  constructor(private readonly definitionsDir: string) {}

  find(name: string): Rubric | null {
    return loadRubrics(this.definitionsDir).rubrics.get(name) ?? null;
  }
}
