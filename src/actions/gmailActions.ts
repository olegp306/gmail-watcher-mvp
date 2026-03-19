import type { OAuth2Client } from "google-auth-library";
import { archiveMessage, markAsRead } from "../gmail.js";
import type { Logger } from "../logger.js";

export async function gmailMarkRead(auth: OAuth2Client, messageId: string, logger: Logger): Promise<void> {
  await markAsRead(auth, messageId, logger);
}

export async function gmailArchive(auth: OAuth2Client, messageId: string, logger: Logger): Promise<void> {
  await archiveMessage(auth, messageId, logger);
}
