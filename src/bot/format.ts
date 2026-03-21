import type { ContextualReplyJson, NormalizedEmail, ReplyContext } from "../types.js";
import { truncateText } from "../utils.js";

/** Escape for Telegram MarkdownV2 if you set parse_mode later. Plain-text sends do not need this. */
export function escapeMarkdownV2(text: string): string {
  return text.replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, "\\$&");
}

export function formatDateShort(ms: number): string {
  try {
    return new Date(ms).toISOString().replace("T", " ").slice(0, 19);
  } catch {
    return "?";
  }
}

export function formatRecentEmailList(emails: NormalizedEmail[], bodyChars: number): string {
  if (!emails.length) {
    return "No messages found.";
  }
  const lines: string[] = [`Recent (${emails.length}):`, ""];
  for (const e of emails) {
    const sum = truncateText(e.snippet || e.bodyText, bodyChars);
    lines.push(`• ${formatDateShort(e.internalDate)}`);
    lines.push(`  From: ${truncateText(e.from, 120)}`);
    lines.push(`  Subject: ${truncateText(e.subject || "(no subject)", 120)}`);
    lines.push(`  ${sum}`);
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

export function formatThreadPreview(emails: NormalizedEmail[], bodyChars: number): string {
  if (!emails.length) {
    return "Thread is empty.";
  }
  const lines: string[] = [`Thread (${emails.length} messages):`, ""];
  for (const e of emails) {
    lines.push(`--- ${formatDateShort(e.internalDate)} ---`);
    lines.push(`From: ${e.from}`);
    lines.push(`Subject: ${e.subject || "(no subject)"}`);
    lines.push(truncateText(e.bodyText || e.snippet, bodyChars));
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

export function formatContextReplyPreview(
  context: ReplyContext,
  reply: ContextualReplyJson | null,
  fallbackNote?: string,
): string {
  const target = context.targetMessage;
  const targetSum = truncateText(target.bodyText || target.snippet, 400);
  const histLines = context.recentMessages
    .map(
      (t, i) =>
        `${i + 1}. [${t.direction}] ${t.date.slice(0, 19)} ${t.subject}\n${truncateText(t.bodyText, 280)}`,
    )
    .join("\n\n");

  const parts = [
    "Contextual reply",
    "",
    "Target:",
    `From: ${truncateText(target.from, 160)}`,
    `Subject: ${target.subject || "(no subject)"}`,
    `Summary: ${targetSum}`,
    "",
    "Recent history:",
    histLines || "(none)",
  ];

  if (fallbackNote) {
    parts.push("", fallbackNote);
  }

  if (reply) {
    parts.push(
      "",
      "--- Draft ---",
      reply.draftReply,
      "",
      `Tone: ${reply.tone}`,
      `Review: ${reply.needsHumanReview ? "yes" : "no"}`,
      `Notes: ${reply.reasoningSummary}`,
    );
  }

  return parts.join("\n");
}

export function formatHelpInboxAssistant(defaultLimit: number): string {
  return [
    "Inbox assistant — examples:",
    "",
    `Slash: /read_last ${defaultLimit}  |  /from you@x.com 3  |  /thread you@x.com`,
    "/search invoice  |  /reply_last_context  |  /reply_from you@x.com",
    "",
    "Free text:",
    '"read my last 5 emails", "show 3 unread", "recent emails from HR@co.com"',
    '"show thread with recruiter@co.com", "search invoice", "reply from alice@x.com"',
    "",
    "Also use /summary_today, /last_email, /status, etc. (see /help)",
  ].join("\n");
}
