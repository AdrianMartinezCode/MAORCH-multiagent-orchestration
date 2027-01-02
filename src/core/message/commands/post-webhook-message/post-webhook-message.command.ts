export class PostWebhookMessageCommand {
  constructor(
    /** The webhook's name; the message is from `source:<name>`. */
    readonly source: string,
    readonly to: string,
    readonly body: string,
  ) {}
}
