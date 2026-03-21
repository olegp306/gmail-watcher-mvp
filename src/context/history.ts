import type { OAuth2Client } from "google-auth-library";
import {
  getConversationHistoryByContact,
  getMessageDetails,
  getThreadMessages,
} from "../gmail.js";
import type { Logger } from "../logger.js";
import type { NormalizedEmail, ReplyContext, ReplyContextTurn } from "../types.js";
import { extractPrimaryEmail, truncateText } from "../utils.js";

export function resolveContactForReply(target: NormalizedEmail, profileEmail: string): string {
  const fromE = extractPrimaryEmail(target.from);
  if (fromE && fromE !== profileEmail) {
    return fromE;
  }
  const other = target.to.find((t) => t !== profileEmail);
  return other ?? fromE ?? profileEmail;
}

function uniqById(messages: NormalizedEmail[]): NormalizedEmail[] {
  const map = new Map<string, NormalizedEmail>();
  for (const m of messages) {
    map.set(m.id, m);
  }
  return [...map.values()].sort((a, b) => a.internalDate - b.internalDate);
}

export function messageToTurn(
  m: NormalizedEmail,
  profileEmail: string,
  bodyMaxChars: number,
): ReplyContextTurn {
  const fromAddr = extractPrimaryEmail(m.from);
  const direction: ReplyContextTurn["direction"] =
    fromAddr && fromAddr === profileEmail ? "outgoing" : "incoming";
  return {
    direction,
    from: m.from,
    date: new Date(m.internalDate).toISOString(),
    subject: m.subject || "(no subject)",
    bodyText: truncateText(m.bodyText || m.snippet, bodyMaxChars),
  };
}

export async function buildReplyContext(
  auth: OAuth2Client,
  logger: Logger,
  messageId: string,
  profileEmail: string,
  historyDepth: number,
  bodyMaxChars: number,
): Promise<ReplyContext> {
  const target = await getMessageDetails(auth, messageId, logger);
  const contact = resolveContactForReply(target, profileEmail);

  const threadCap = Math.max(historyDepth + 4, 10);
  let threadMsgs = await getThreadMessages(auth, logger, target.threadId, threadCap);
  let merged = uniqById(threadMsgs);

  const contactTurns = merged.filter((m) => {
    const f = extractPrimaryEmail(m.from);
    const involves =
      f === contact ||
      m.to.includes(contact) ||
      (f === profileEmail && m.to.includes(contact));
    return involves;
  });

  if (merged.length < 2 || contactTurns.length < 1) {
    const extra = await getConversationHistoryByContact(auth, logger, contact, threadCap);
    merged = uniqById([...merged, ...extra]);
  }

  const take = Math.max(historyDepth, 4);
  const recent = merged.slice(-take);
  const recentMessages = recent.map((m) => messageToTurn(m, profileEmail, bodyMaxChars));

  return {
    targetMessage: target,
    contact,
    recentMessages,
    condensedSummary: `${recentMessages.length} message(s) in context with ${contact}`,
  };
}

export async function buildContactHistory(
  auth: OAuth2Client,
  logger: Logger,
  contact: string,
  profileEmail: string,
  limit: number,
  bodyMaxChars: number,
): Promise<ReplyContextTurn[]> {
  const raw = contact.trim();
  if (!raw.includes("@")) {
    return [];
  }
  const msgs = await getConversationHistoryByContact(auth, logger, raw, limit);
  return msgs.map((m) => messageToTurn(m, profileEmail, bodyMaxChars));
}
