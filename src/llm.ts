import type { AppConfig } from "./config.js";
import type {
  ClassificationCategory,
  ContextualReplyJson,
  LlmClassificationJson,
  ParsedEmail,
  ReplyContext,
} from "./types.js";
import type { Logger } from "./logger.js";
import { maskSecret } from "./logger.js";
import { truncateText } from "./utils.js";

const VALID_CATEGORIES: ClassificationCategory[] = [
  "invoice",
  "legal",
  "hr",
  "interview",
  "personal",
  "newsletter",
  "system",
  "unknown",
];

function isCategory(value: string): value is ClassificationCategory {
  return (VALID_CATEGORIES as string[]).includes(value);
}

function trimExcerpt(text: string, maxLen: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= maxLen) return t;
  return `${t.slice(0, maxLen)}…`;
}

export function classifyEmailPrompt(email: ParsedEmail): string {
  const body = trimExcerpt(email.body || email.snippet, 6000);
  return `You classify emails for a personal assistant. Output a single JSON object only. No markdown, no code fences, no extra text.

Rules:
- Use only the email content provided. Do not invent facts or commitments.
- If the sender asks a direct question or requests action, needsReply=true.
- Newsletters, digests, automated notifications: usually needsReply=false, category newsletter or system, important=false unless urgent account/security.
- draftReply: short, polite, professional; if unclear, use a safe acknowledgment without promising specifics.

Allowed category values: invoice, legal, hr, interview, personal, newsletter, system, unknown

Email:
From: ${email.from}
Subject: ${email.subject}
Snippet: ${email.snippet}
Body: ${body}

Return JSON with keys: important (boolean), needsReply (boolean), category (string), summary (string), reason (string), confidence (number 0-1), draftReply (string, optional if needsReply false).`;
}

export function refreshSummaryPrompt(email: ParsedEmail): string {
  return `${classifyEmailPrompt(email)}\n\nTask: Re-evaluate and produce an updated JSON classification as above.`;
}

function parseJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("No JSON object in model output");
  }
  return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
}

function validateLlmJson(obj: unknown): LlmClassificationJson | null {
  if (!obj || typeof obj !== "object") return null;
  const r = obj as Record<string, unknown>;
  if (typeof r.important !== "boolean") return null;
  if (typeof r.needsReply !== "boolean") return null;
  if (typeof r.category !== "string") return null;
  if (typeof r.summary !== "string") return null;
  if (typeof r.reason !== "string") return null;
  const out: LlmClassificationJson = {
    important: r.important,
    needsReply: r.needsReply,
    category: r.category,
    summary: r.summary,
    reason: r.reason,
  };
  if (typeof r.confidence === "number" && Number.isFinite(r.confidence)) {
    out.confidence = r.confidence;
  }
  if (typeof r.draftReply === "string") {
    out.draftReply = r.draftReply;
  }
  return out;
}

export async function callLlmJson(
  cfg: AppConfig,
  logger: Logger,
  userPrompt: string,
): Promise<LlmClassificationJson | null> {
  if (!cfg.llmEnabled || !cfg.llmBaseUrl || !cfg.llmApiKey || !cfg.llmModel) {
    return null;
  }

  const url = `${cfg.llmBaseUrl}/v1/chat/completions`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), cfg.llmTimeoutMs);

  try {
    logger.debug("LLM request", { url, model: cfg.llmModel, key: maskSecret(cfg.llmApiKey) });
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.llmApiKey}`,
      },
      body: JSON.stringify({
        model: cfg.llmModel,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              "You output strict JSON only for email classification. Never wrap in markdown. Never add commentary.",
          },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text();
      logger.warn("LLM HTTP error", { status: res.status, bodyPreview: text.slice(0, 200) });
      return null;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      logger.warn("LLM response missing content");
      return null;
    }

    const parsed = parseJsonObject(content);
    const validated = validateLlmJson(parsed);
    if (!validated) {
      logger.warn("LLM JSON validation failed", { preview: content.slice(0, 200) });
      return null;
    }
    if (!isCategory(validated.category)) {
      validated.category = "unknown";
    }
    return validated;
  } catch (error) {
    logger.warn("LLM request failed", { error: String(error) });
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function validateContextualReplyJson(obj: unknown): ContextualReplyJson | null {
  if (!obj || typeof obj !== "object") return null;
  const r = obj as Record<string, unknown>;
  if (typeof r.draftReply !== "string") return null;
  if (typeof r.tone !== "string") return null;
  if (typeof r.reasoningSummary !== "string") return null;
  if (typeof r.needsHumanReview !== "boolean") return null;
  return {
    draftReply: r.draftReply,
    tone: r.tone,
    reasoningSummary: r.reasoningSummary,
    needsHumanReview: r.needsHumanReview,
  };
}

export async function generateContextualReply(
  cfg: AppConfig,
  logger: Logger,
  context: ReplyContext,
): Promise<ContextualReplyJson | null> {
  if (!cfg.llmEnabled || !cfg.llmBaseUrl || !cfg.llmApiKey || !cfg.llmModel) {
    return null;
  }

  const target = context.targetMessage;
  const targetBody = truncateText(target.bodyText || target.snippet, 4000);
  const targetBlock = `From: ${target.from}\nSubject: ${target.subject}\nDate: ${new Date(target.internalDate).toISOString()}\nBody:\n${targetBody}`;

  const historyBlock = context.recentMessages
    .map(
      (t, i) =>
        `${i + 1}. [${t.direction}] ${t.date}\nSubject: ${t.subject}\nFrom line: ${t.from}\n${t.bodyText}`,
    )
    .join("\n\n---\n\n");

  const userPrompt = `You draft email replies. Output a single JSON object only. No markdown, no code fences, no extra keys.

Rules:
- Rely on the recent communication history and the target message. Do not invent facts, dates, amounts, or commitments.
- Keep the reply concise, natural, and appropriate for email.
- If context is insufficient, state that in reasoningSummary and use a cautious draft that asks for missing details or acknowledges without promising action.
- Preserve continuity with prior messages when possible.
- Prefer professional neutral tone unless prior messages clearly use another tone.

Contact focus: ${context.contact}
${context.condensedSummary ? `Note: ${context.condensedSummary}` : ""}

Target message to reply to:
${targetBlock}

Recent conversation (oldest to newest):
${historyBlock.slice(0, 12000)}

Return JSON with keys: draftReply (string), tone (string), reasoningSummary (string), needsHumanReview (boolean).`;

  const url = `${cfg.llmBaseUrl}/v1/chat/completions`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), cfg.llmTimeoutMs);

  try {
    logger.debug("LLM contextual reply request", { url, model: cfg.llmModel, key: maskSecret(cfg.llmApiKey) });
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.llmApiKey}`,
      },
      body: JSON.stringify({
        model: cfg.llmModel,
        temperature: 0.35,
        messages: [
          {
            role: "system",
            content:
              "You output strict JSON only for email reply drafting. Never wrap in markdown. Never add commentary outside JSON.",
          },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text();
      logger.warn("LLM contextual reply HTTP error", { status: res.status, bodyPreview: text.slice(0, 200) });
      return null;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      logger.warn("LLM contextual reply missing content");
      return null;
    }

    const parsed = parseJsonObject(content);
    const validated = validateContextualReplyJson(parsed);
    if (!validated) {
      logger.warn("LLM contextual reply JSON validation failed", { preview: content.slice(0, 200) });
      return null;
    }
    return validated;
  } catch (error) {
    logger.warn("LLM contextual reply failed", { error: String(error) });
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export function llmJsonToPartialClassification(json: LlmClassificationJson): {
  important: boolean;
  needsReply: boolean;
  category: ClassificationCategory;
  summary: string;
  reason: string;
  confidence?: number;
  draftReply?: string;
} {
  return {
    important: json.important,
    needsReply: json.needsReply,
    category: isCategory(json.category) ? json.category : "unknown",
    summary: json.summary,
    reason: json.reason,
    confidence: json.confidence,
    draftReply: json.draftReply,
  };
}
