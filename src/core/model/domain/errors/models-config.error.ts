/** `config/models.json` does not load: the entry and field, and what is wrong. */
export class ModelsConfigError extends Error {
  constructor(file: string, where: string, problem: string) {
    super(`${file}: "${where}" ${problem}`);
    this.name = "ModelsConfigError";
  }
}
