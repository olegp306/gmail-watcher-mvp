import type { ClassificationResult, ParsedEmail } from "../types.js";

export function importanceLabel(important: boolean): string {
  return important ? "high" : "low";
}

export function formatImportantEmailMessage(email: ParsedEmail, result: ClassificationResult): string {
  const lines = [
    "📩 Important email",
    "",
    `From: ${email.from || "(unknown)"}`,
    `Subject: ${email.subject || "(no subject)"}`,
    `Category: ${result.category}`,
    `Importance: ${importanceLabel(result.important)}`,
    `Needs reply: ${result.needsReply ? "yes" : "no"}`,
    `Source: ${result.source}`,
    "",
    "Summary:",
    result.summary,
    "",
    "Reason:",
    result.reason,
  ];

  if (result.draftReply) {
    lines.push("", "Draft reply:", result.draftReply);
  }

  lines.push("", `Message id: ${email.id}`);

  return lines.join("\n");
}

export function formatLogNotification(email: ParsedEmail, result: ClassificationResult): string {
  return formatImportantEmailMessage(email, result);
}
