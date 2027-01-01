export class ScaffoldPluginQuery {
  constructor(
    readonly repo: string,
    readonly id: string,
    readonly agents?: string[],
  ) {}
}
