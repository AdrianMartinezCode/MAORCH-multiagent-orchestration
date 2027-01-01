import { readFileSync } from "node:fs";
import {
  type ModelsConfig,
  ModelsConfigError,
  parseModelsConfig,
} from "../../../core/model/domain/model/models-config.ts";

/** Reads and checks `config/models.json` (ADR 0062). */
export function loadModelsConfig(path = "config/models.json"): ModelsConfig {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    throw new ModelsConfigError(
      path,
      "(root)",
      `cannot be read: ${(err as Error).message}`,
    );
  }
  return parseModelsConfig(raw, path);
}
