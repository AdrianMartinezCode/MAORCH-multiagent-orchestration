// The skill store in the feature registry (ADR 0224,
// docs/plan/skill-store/s1-store.md). So far only its tables.
import { defineFeature } from "../adapter-types.ts";
import { SKILLS_MIGRATION } from "./adapters/out/sqlite/migration.ts";

export const skills = defineFeature({
  id: "skills",
  migrations: [SKILLS_MIGRATION],
});
