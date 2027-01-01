/** One load error or warning: the file, the field when there is one, the problem. */
export type PluginIssueLineResponse = string;

export const pluginIssueLine = (e: {
  file: string;
  field: string | null;
  problem: string;
}): PluginIssueLineResponse =>
  `${e.file}${e.field ? ` "${e.field}"` : ""}: ${e.problem}`;
