/** `read_workflow` as the model sees it (ADR 0108). */
export const READ_WORKFLOW_SPEC = {
  name: "read_workflow",
  description:
    "Read a workflow you may use: without 'file' its router (files, sub-workflows, who does what); with 'file' one file of it.",
  parameters: {
    type: "object",
    properties: {
      workflow: {
        type: "string",
        description:
          "The workflow name, or a path of sub-workflow names such as dev-change/hotfix",
      },
      file: {
        type: "string",
        description: "A .md path from the router, relative to the workflow",
      },
    },
    required: ["workflow"],
  },
};
