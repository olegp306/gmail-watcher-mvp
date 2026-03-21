import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { google, gmail_v1 } from "googleapis";
import type { OAuth2Client } from "google-auth-library";
import type { NormalizedEmail, ParsedEmail } from "./types.js";
import type { Logger } from "./logger.js";
import { extractEmailsFromHeader } from "./utils.js";

const TOKEN_PATH = path.resolve("data/token.json");
const CREDENTIALS_PATH = path.resolve("credentials.json");

const SCOPES = ["https://www.googleapis.com/auth/gmail.modify"];

function getHeader(
  headers: gmail_v1.Schema$MessagePartHeader[] | undefined,
  name: string,
): string {
  return headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? "";
}

function decodeBase64Url(data: string): string {
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf-8");
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTextFromParts(parts: gmail_v1.Schema$MessagePart[] | undefined): { plain: string; html: string } {
  let plain = "";
  let html = "";
  if (!parts?.length) return { plain, html };

  for (const part of parts) {
    if (part.mimeType === "text/plain" && part.body?.data) {
      plain = decodeBase64Url(part.body.data);
      if (plain.trim()) return { plain, html };
    }
  }

  for (const part of parts) {
    if (part.mimeType === "text/html" && part.body?.data) {
      html = decodeBase64Url(part.body.data);
    }
    if (part.parts?.length) {
      const nested = extractTextFromParts(part.parts);
      if (nested.plain.trim()) return { plain: nested.plain, html: nested.html || html };
      if (nested.html && !html) html = nested.html;
    }
  }

  if (!plain.trim() && html) {
    plain = stripHtml(html);
  }

  return { plain, html };
}

function extractText(payload?: gmail_v1.Schema$MessagePart): string {
  if (!payload) return "";

  if (payload.mimeType === "text/plain" && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }

  if (payload.mimeType === "text/html" && payload.body?.data) {
    return stripHtml(decodeBase64Url(payload.body.data));
  }

  if (payload.parts?.length) {
    const { plain, html } = extractTextFromParts(payload.parts);
    if (plain.trim()) return plain;
    if (html) return stripHtml(html);
  }

  return "";
}

function normalizeGmailMessage(msg: gmail_v1.Schema$Message): NormalizedEmail {
  const headers = msg.payload?.headers;
  const labelIds = (msg.labelIds ?? []) as string[];
  const from = getHeader(headers, "From");
  const toRaw = getHeader(headers, "To");
  const ccRaw = getHeader(headers, "Cc");
  const toEmails = extractEmailsFromHeader(toRaw);
  const ccEmails = extractEmailsFromHeader(ccRaw);
  return {
    id: msg.id ?? "",
    threadId: msg.threadId ?? "",
    from,
    to: toEmails,
    cc: ccEmails.length ? ccEmails : undefined,
    subject: getHeader(headers, "Subject"),
    snippet: msg.snippet ?? "",
    bodyText: extractText(msg.payload),
    internalDate: Number(msg.internalDate ?? 0),
    isUnread: labelIds.includes("UNREAD"),
    labels: labelIds,
  };
}

function normalizedToParsed(n: NormalizedEmail): ParsedEmail {
  return {
    id: n.id,
    threadId: n.threadId,
    from: n.from,
    subject: n.subject,
    snippet: n.snippet,
    body: n.bodyText,
    internalDate: n.internalDate,
  };
}

export type ListRecentOptions = {
  unreadOnly?: boolean;
  /** Extra Gmail search terms (combined with inbox/unread filters). */
  q?: string;
};

async function promptForCode(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    throw new Error(
      "Gmail token missing and stdin is not a TTY. Complete OAuth once locally or copy data/token.json, then restart.",
    );
  }
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const answer = await new Promise<string>((resolve) => {
    rl.question(question, (value) => resolve(value.trim()));
  });

  rl.close();
  return answer;
}

export async function getAuthClient(logger: Logger): Promise<OAuth2Client> {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    throw new Error(
      "credentials.json not found. Copy credentials.json.example to credentials.json and paste your Google OAuth credentials.",
    );
  }

  const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, "utf-8"));
  const { client_secret, client_id, redirect_uris } = credentials.installed || credentials.web;

  const oAuth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);

  if (!fs.existsSync(TOKEN_PATH)) {
    logger.info("No Gmail token found; starting OAuth flow");
    const authUrl = oAuth2Client.generateAuthUrl({
      access_type: "offline",
      scope: SCOPES,
      prompt: "consent",
    });

    console.log("Open this URL in your browser and authorize the app:\n");
    console.log(authUrl);
    console.log();

    const code = await promptForCode("Paste the authorization code here: ");
    const { tokens } = await oAuth2Client.getToken(code);

    oAuth2Client.setCredentials(tokens);
    fs.mkdirSync(path.dirname(TOKEN_PATH), { recursive: true });
    fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));
    logger.info("Saved Gmail token", { path: TOKEN_PATH });
  } else {
    const token = JSON.parse(fs.readFileSync(TOKEN_PATH, "utf-8"));
    oAuth2Client.setCredentials(token);
  }

  return oAuth2Client;
}

export async function getProfileEmail(auth: OAuth2Client, logger: Logger): Promise<string> {
  const gmail = google.gmail({ version: "v1", auth });
  try {
    const res = await gmail.users.getProfile({ userId: "me" });
    const addr = res.data.emailAddress?.toLowerCase().trim();
    return addr ?? "";
  } catch (error) {
    logger.error("getProfileEmail failed", { error: String(error) });
    throw error;
  }
}

export async function getMessageDetails(auth: OAuth2Client, messageId: string, logger: Logger): Promise<NormalizedEmail> {
  const gmail = google.gmail({ version: "v1", auth });
  try {
    const res = await gmail.users.messages.get({
      userId: "me",
      id: messageId,
      format: "full",
    });
    return normalizeGmailMessage(res.data);
  } catch (error) {
    logger.error("getMessageDetails failed", { messageId, error: String(error) });
    throw error;
  }
}

export async function listRecentMessages(
  auth: OAuth2Client,
  logger: Logger,
  limit: number,
  options?: ListRecentOptions,
): Promise<NormalizedEmail[]> {
  const gmail = google.gmail({ version: "v1", auth });
  const maxResults = Math.min(Math.max(1, limit), 50);
  let q = options?.q?.trim() ?? "";
  if (options?.unreadOnly) {
    q = q ? `${q} is:unread` : "is:unread in:inbox";
  } else if (!q) {
    q = "in:inbox";
  }
  try {
    const res = await gmail.users.messages.list({
      userId: "me",
      maxResults,
      q,
    });
    const ids = (res.data.messages ?? []).map((m) => m.id!).filter(Boolean);
    const out: NormalizedEmail[] = [];
    for (const id of ids) {
      out.push(await getMessageDetails(auth, id, logger));
    }
    return out;
  } catch (error) {
    logger.error("listRecentMessages failed", { error: String(error) });
    throw error;
  }
}

export async function searchMessages(
  auth: OAuth2Client,
  logger: Logger,
  query: string,
  limit: number,
): Promise<NormalizedEmail[]> {
  const q = query.trim();
  if (!q) return [];
  return listRecentMessages(auth, logger, limit, { q });
}

export async function getThreadMessages(
  auth: OAuth2Client,
  logger: Logger,
  threadId: string,
  limit?: number,
): Promise<NormalizedEmail[]> {
  const gmail = google.gmail({ version: "v1", auth });
  const cap = Math.min(limit ?? 30, 50);
  try {
    const res = await gmail.users.threads.get({
      userId: "me",
      id: threadId,
      format: "full",
    });
    const messages = res.data.messages ?? [];
    const sorted = [...messages].sort((a, b) => Number(a.internalDate) - Number(b.internalDate));
    const slice = sorted.slice(-cap);
    const out: NormalizedEmail[] = [];
    for (const m of slice) {
      if (!m.id) continue;
      out.push(await getMessageDetails(auth, m.id, logger));
    }
    return out;
  } catch (error) {
    logger.error("getThreadMessages failed", { threadId, error: String(error) });
    throw error;
  }
}

export async function getConversationHistoryByContact(
  auth: OAuth2Client,
  logger: Logger,
  contact: string,
  limit: number,
): Promise<NormalizedEmail[]> {
  const gmail = google.gmail({ version: "v1", auth });
  const raw = contact.trim().replace(/["']/g, "");
  if (!raw.includes("@")) {
    return [];
  }
  const maxResults = Math.min(Math.max(1, limit), 50);
  const q = `(from:${raw} OR to:${raw}) (in:inbox OR in:sent) newer_than:365d`;
  try {
    const res = await gmail.users.messages.list({
      userId: "me",
      q,
      maxResults,
    });
    const ids = (res.data.messages ?? []).map((m) => m.id!).filter(Boolean);
    const details: NormalizedEmail[] = [];
    for (const id of ids) {
      details.push(await getMessageDetails(auth, id, logger));
    }
    details.sort((a, b) => a.internalDate - b.internalDate);
    return details.slice(-maxResults);
  } catch (error) {
    logger.error("getConversationHistoryByContact failed", { contact: raw, error: String(error) });
    throw error;
  }
}

export async function listInboxUnreadMessageIds(auth: OAuth2Client, logger: Logger): Promise<string[]> {
  const gmail = google.gmail({ version: "v1", auth });
  try {
    const res = await gmail.users.messages.list({
      userId: "me",
      labelIds: ["INBOX"],
      q: "is:unread newer_than:2d",
      maxResults: 20,
    });

    return (res.data.messages ?? []).map((m) => m.id!).filter(Boolean);
  } catch (error) {
    logger.error("listInboxUnreadMessageIds failed", { error: String(error) });
    throw error;
  }
}

export async function getMessage(auth: OAuth2Client, id: string, logger: Logger): Promise<ParsedEmail> {
  const n = await getMessageDetails(auth, id, logger);
  return normalizedToParsed(n);
}

export async function markAsRead(auth: OAuth2Client, messageId: string, logger: Logger): Promise<void> {
  const gmail = google.gmail({ version: "v1", auth });
  try {
    await gmail.users.messages.modify({
      userId: "me",
      id: messageId,
      requestBody: { removeLabelIds: ["UNREAD"] },
    });
    logger.info("Marked message as read", { messageId });
  } catch (error) {
    logger.error("markAsRead failed", { messageId, error: String(error) });
    throw error;
  }
}

export async function archiveMessage(auth: OAuth2Client, messageId: string, logger: Logger): Promise<void> {
  const gmail = google.gmail({ version: "v1", auth });
  try {
    await gmail.users.messages.modify({
      userId: "me",
      id: messageId,
      requestBody: { removeLabelIds: ["INBOX"] },
    });
    logger.info("Archived message", { messageId });
  } catch (error) {
    logger.error("archiveMessage failed", { messageId, error: String(error) });
    throw error;
  }
}
