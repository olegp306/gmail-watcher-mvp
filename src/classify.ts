import type { AppConfig } from "./config.js";
import type { ClassificationResult, ParsedEmail } from "./types.js";
import type { Logger } from "./logger.js";
import {
  callLlmJson,
  classifyEmailPrompt,
  llmJsonToPartialClassification,
  refreshSummaryPrompt,
} from "./llm.js";

function haystackOf(email: ParsedEmail): string {
  return `${email.from}\n${email.subject}\n${email.snippet}\n${email.body}`.toLowerCase();
}

function detectCategory(haystack: string, fromLower: string): ClassificationResult["category"] {
  if (/no-?reply|noreply|donotreply|mailer-daemon|automated message|do not reply/.test(fromLower + haystack)) {
    return "system";
  }
  if (/unsubscribe|view in browser|weekly digest|email preferences|manage subscription/.test(haystack)) {
    return "newsletter";
  }
  if (/\binvoice\b|\bpayment due\b|\breceipt\b|\bbill\b|\bamount due\b|\bpay now\b/.test(haystack)) {
    return "invoice";
  }
  if (/\blawyer\b|\battorney\b|\blegal\b|\bcourt\b|\btermination\b|\blitigation\b/.test(haystack)) {
    return "legal";
  }
  if (/\bhr\b|\bhuman resources\b|\brecruiter\b|\bbenefits\b|\boffer letter\b|\bemployment\b/.test(haystack)) {
    return "hr";
  }
  if (/\binterview\b|\bscreening\b|\bavailability\b|\bschedule (a |an |your )?(call|meeting|interview)\b/.test(haystack)) {
    return "interview";
  }
  if (/@gmail\.com|@yahoo\.|@icloud\.|@proton\./.test(fromLower) && !/newsletter|digest|team@|support@|hello@/.test(haystack)) {
    return "personal";
  }
  return "unknown";
}

function isVip(haystack: string, vipSenders: string[]): boolean {
  return vipSenders.some((sender) => haystack.includes(sender));
}

function hasKeyword(haystack: string, keywords: string[]): boolean {
  return keywords.some((keyword) => haystack.includes(keyword));
}

export function classifyEmailHeuristic(email: ParsedEmail, cfg: AppConfig): ClassificationResult {
  const haystack = haystackOf(email);
  const fromLower = email.from.toLowerCase();
  const category = detectCategory(haystack, fromLower);
  const vip = isVip(haystack, cfg.vipSenders);
  const keywordHit = hasKeyword(haystack, cfg.keywords);
  const categoryBoost =
    cfg.importantCategories.includes(category) && category !== "newsletter" && category !== "system";

  const suppressNoise = (category === "newsletter" || category === "system") && !vip;
  const important = !suppressNoise && (vip || keywordHit || categoryBoost);

  const needsReply = important && category !== "newsletter" && category !== "system";

  const summary = email.snippet || email.subject || "No summary available";
  const reasonParts: string[] = [];
  if (vip) reasonParts.push("VIP sender");
  if (keywordHit) reasonParts.push("keyword match");
  if (categoryBoost) reasonParts.push(`category=${category}`);
  if (suppressNoise) reasonParts.push("filtered as bulk/system");
  if (!important && !suppressNoise) reasonParts.push("no strong signals");

  const draftReply = important
    ? "Thanks for your message. I have received it and will review and respond as soon as I can."
    : undefined;

  return {
    important,
    needsReply,
    category,
    summary,
    reason: reasonParts.join("; ") || "heuristic",
    draftReply,
    source: "heuristic",
  };
}

function mergeHybrid(
  email: ParsedEmail,
  heuristic: ClassificationResult,
  llm: ReturnType<typeof llmJsonToPartialClassification> | null,
  cfg: AppConfig,
  preferLlmContent: boolean,
): ClassificationResult {
  if (!llm) {
    return heuristic;
  }

  const haystack = haystackOf(email);
  const vip = isVip(haystack, cfg.vipSenders);
  const strongBulk = (heuristic.category === "newsletter" || heuristic.category === "system") && !vip;

  if (strongBulk && !preferLlmContent) {
    return { ...heuristic, source: "heuristic" };
  }

  const important = strongBulk ? false : llm.important || heuristic.important;
  const needsReply = strongBulk ? false : llm.needsReply || heuristic.needsReply;
  const category = strongBulk ? heuristic.category : llm.category;

  const summary = preferLlmContent
    ? llm.summary.trim() || heuristic.summary
    : llm.summary.trim().length >= 8
      ? llm.summary
      : heuristic.summary;
  const reason = preferLlmContent
    ? llm.reason.trim() || heuristic.reason
    : `${heuristic.reason} | llm: ${llm.reason}`;
  const draftReply = (llm.draftReply && llm.draftReply.trim()) || heuristic.draftReply;

  return {
    important,
    needsReply,
    category,
    summary,
    reason,
    confidence: llm.confidence,
    draftReply,
    source: strongBulk ? "hybrid" : preferLlmContent ? "llm" : "hybrid",
  };
}

export async function classifyEmail(
  email: ParsedEmail,
  cfg: AppConfig,
  logger: Logger,
): Promise<ClassificationResult> {
  const heuristic = classifyEmailHeuristic(email, cfg);
  if (!cfg.llmEnabled) {
    logger.debug("Classification source=heuristic (LLM disabled)", { messageId: email.id });
    return heuristic;
  }

  const raw = await callLlmJson(cfg, logger, classifyEmailPrompt(email));
  const partial = raw ? llmJsonToPartialClassification(raw) : null;
  const merged = mergeHybrid(email, heuristic, partial, cfg, false);
  logger.info("Classification done", {
    messageId: email.id,
    source: merged.source,
    important: merged.important,
    category: merged.category,
  });
  return merged;
}

export async function refreshEmailClassification(
  email: ParsedEmail,
  cfg: AppConfig,
  logger: Logger,
): Promise<ClassificationResult> {
  const heuristic = classifyEmailHeuristic(email, cfg);
  if (!cfg.llmEnabled) {
    logger.info("Refresh summary: LLM disabled, returning heuristic", { messageId: email.id });
    return heuristic;
  }

  const raw = await callLlmJson(cfg, logger, refreshSummaryPrompt(email));
  const partial = raw ? llmJsonToPartialClassification(raw) : null;
  const merged = mergeHybrid(email, heuristic, partial, cfg, true);
  merged.source = partial ? "llm" : "heuristic";
  logger.info("Refresh classification done", { messageId: email.id, source: merged.source });
  return merged;
}
