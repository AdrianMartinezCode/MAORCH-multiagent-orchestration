import type { Rubric } from "../../domain/model/rubric.ts";

export interface RubricRepository {
  /** The rubric `name`, read fresh on each call; null when no file has it. */
  find(name: string): Rubric | null;
}
