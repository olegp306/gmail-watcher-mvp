import type { BotIntent } from "../types.js";

function clampLimit(n: number, fallback: number): number {
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.floor(n), 20);
}

/** Slash commands for inbox assistant (excludes legacy /summary_today etc.). */
export function parseNewSlashCommand(text: string, defaultLimit: number): BotIntent | null {
  const t = text.trim();
  const parts = t.split(/\s+/);
  const cmd = parts[0]?.toLowerCase() ?? "";

  if (cmd === "/read_last") {
    const n = parts[1] ? Number(parts[1]) : defaultLimit;
    const unread = /unread/i.test(t);
    return { type: "read_recent", limit: clampLimit(n, defaultLimit), unreadOnly: unread };
  }

  if (cmd === "/from") {
    const contact = parts[1];
    if (!contact) return null;
    const n = parts[2] ? Number(parts[2]) : defaultLimit;
    return { type: "read_from_sender", contact, limit: clampLimit(n, defaultLimit) };
  }

  if (cmd === "/thread") {
    const contact = parts[1];
    if (!contact) return null;
    return { type: "show_thread", contactOrQuery: contact };
  }

  if (cmd === "/search") {
    const q = parts.slice(1).join(" ").trim();
    if (!q) return null;
    return { type: "search_mail", query: q, limit: 10 };
  }

  if (cmd === "/reply_last_context") {
    return { type: "reply_last_with_context" };
  }

  if (cmd === "/reply_from") {
    const contact = parts[1];
    if (!contact) return null;
    return { type: "reply_from_sender_with_context", contact };
  }

  return null;
}

export function parseFreeTextIntent(text: string, defaultLimit: number): BotIntent | null {
  const raw = text.trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();

  if (/^(help|commands|\?)$/i.test(raw)) {
    return null;
  }

  if (/important\s+emails?\s+today|show\s+important\s+today/.test(lower)) {
    return { type: "important_today" };
  }

  if (/^search\s+/i.test(raw)) {
    const body = raw.replace(/^search\s+/i, "").trim();
    if (body) {
      return { type: "search_mail", query: body, limit: 10 };
    }
  }

  let m: RegExpMatchArray | null;

  m = raw.match(/\bread\s+my\s+last\s+(\d+)\s+emails?\b/i);
  if (m) return { type: "read_recent", limit: clampLimit(Number(m[1]), defaultLimit), unreadOnly: false };

  m = raw.match(/\bshow\s+last\s+(\d+)\s+emails?\s+from\s+(\S+)\b/i);
  if (m) return { type: "read_from_sender", contact: m[2], limit: clampLimit(Number(m[1]), defaultLimit) };

  m = raw.match(/\bshow\s+last\s+(\d+)\s+emails?\b/i);
  if (m) return { type: "read_recent", limit: clampLimit(Number(m[1]), defaultLimit), unreadOnly: false };

  m = raw.match(/\bshow\s+(\d+)\s+unread\b/i);
  if (m) return { type: "read_recent", limit: clampLimit(Number(m[1]), defaultLimit), unreadOnly: true };

  m = raw.match(/\brecent\s+emails?\s+from\s+(\S+)/i);
  if (m) return { type: "read_from_sender", contact: m[1], limit: defaultLimit };

  m = raw.match(/\bshow\s+thread\s+with\s+(\S+)/i) ?? raw.match(/\bthread\s+with\s+(\S+)/i);
  if (m) return { type: "show_thread", contactOrQuery: m[1] };

  m = raw.match(/\bshow\s+thread\s+(\S+)/i);
  if (m) return { type: "show_thread", contactOrQuery: m[1] };

  m = raw.match(/\bsearch\s+mail\s+(.+)/i) ?? raw.match(/\bfind\s+emails?\s+(.+)/i);
  if (m) return { type: "search_mail", query: m[1].trim(), limit: 10 };

  m = raw.match(/\breply\s+last\s+with\s+context\b/i) ?? raw.match(/\bcontext\s+reply\b/i);
  if (m) return { type: "reply_last_with_context" };

  m = raw.match(/\breply\s+from\s+(\S+)/i);
  if (m) return { type: "reply_from_sender_with_context", contact: m[1] };

  return null;
}
