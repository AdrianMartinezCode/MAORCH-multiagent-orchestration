import type { DefaultShapeFile } from "../../domain/model/default-shape.ts";

export interface DefaultShapeReader {
  /**
   * Every default file, by name. Throws when the files cannot be listed, so
   * that no default is taken for gone.
   */
  all(): readonly DefaultShapeFile[];
}
