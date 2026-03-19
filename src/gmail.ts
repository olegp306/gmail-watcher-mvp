import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { google, gmail_v1 } from "googleapis";
import type { OAuth2Client } from "google-auth-library";
import { ParsedEmail } from "./types.js";

const TOKEN_PATH = path.resolve("data/token.json");
const CREDENTIALS_PATH = path.resolve("credentials.json");

const SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"];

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

function extractText(payload?: gmail_v1.Schema$MessagePart): string {
  if (!payload) return "";

  if (payload.mimeType === "text/plain" && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }

  if (payload.mimeType === "text/html" && payload.body?.data) {
    return stripHtml(decodeBase64Url(payload.body.data));
  }

  if (payload.parts?.length) {
    for (const part of payload.parts) {
      const text = extractText(part);
      if (text.trim()) return text;
    }
  }

  return "";
}

async function promptForCode(question: string): Promise<string> {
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

export async function getAuthClient(): Promise<OAuth2Client> {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    throw new Error(
      "credentials.json not found. Copy credentials.json.example to credentials.json and paste your Google OAuth credentials.",
    );
  }

  const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, "utf-8"));
  const { client_secret, client_id, redirect_uris } = credentials.installed || credentials.web;

  const oAuth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);

  if (!fs.existsSync(TOKEN_PATH)) {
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
    console.log(`Saved token to ${TOKEN_PATH}`);
  } else {
    const token = JSON.parse(fs.readFileSync(TOKEN_PATH, "utf-8"));
    oAuth2Client.setCredentials(token);
  }

  return oAuth2Client;
}

export async function listInboxUnreadMessageIds(auth: OAuth2Client): Promise<string[]> {
  const gmail = google.gmail({ version: "v1", auth });
  const res = await gmail.users.messages.list({
    userId: "me",
    labelIds: ["INBOX"],
    q: "is:unread newer_than:2d",
    maxResults: 20,
  });

  return (res.data.messages ?? []).map((m) => m.id!).filter(Boolean);
}

export async function getMessage(auth: OAuth2Client, id: string): Promise<ParsedEmail> {
  const gmail = google.gmail({ version: "v1", auth });
  const res = await gmail.users.messages.get({
    userId: "me",
    id,
    format: "full",
  });

  const msg = res.data;
  const headers = msg.payload?.headers;

  return {
    id: msg.id ?? id,
    threadId: msg.threadId ?? "",
    from: getHeader(headers, "From"),
    subject: getHeader(headers, "Subject"),
    snippet: msg.snippet ?? "",
    body: extractText(msg.payload),
    internalDate: Number(msg.internalDate ?? 0),
  };
}
