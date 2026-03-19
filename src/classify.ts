import { ParsedEmail, Classification } from "./types.js";

const vipSenders = (process.env.VIP_SENDERS ?? "")
  .split(",")
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);

const keywords = (process.env.KEYWORDS ?? "")
  .split(",")
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);

export function classifyEmail(email: ParsedEmail): Classification {
  const haystack = `${email.from}\n${email.subject}\n${email.snippet}\n${email.body}`.toLowerCase();

  const isVip = vipSenders.some((sender) => haystack.includes(sender));
  const hasKeyword = keywords.some((keyword) => haystack.includes(keyword));
  const isNoReply = /no-?reply|noreply/.test(email.from.toLowerCase());
  const looksLikeNewsletter = /unsubscribe|view in browser|mailing list/.test(haystack);

  const important = (isVip || hasKeyword) && !isNoReply && !looksLikeNewsletter;

  return {
    important,
    needsReply: important,
    summary: email.snippet || email.subject || "No summary available",
    reason: important
      ? `Matched VIP=${isVip}, keyword=${hasKeyword}`
      : "No important signals found",
    draftReply: important
      ? "Hi, thanks for your email. I received it and will get back to you shortly."
      : undefined,
  };
}
