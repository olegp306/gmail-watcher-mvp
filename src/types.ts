export type ParsedEmail = {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  snippet: string;
  body: string;
  internalDate: number;
};

/** Full Gmail message shape used for inbox assistant features. */
export type NormalizedEmail = {
  id: string;
  threadId: string;
  from: string;
  to: string[];
  cc?: string[];
  subject: string;
  snippet: string;
  bodyText: string;
  internalDate: number;
  isUnread: boolean;
  labels: string[];
};

export type ReplyContextTurn = {
  direction: "incoming" | "outgoing";
  from: string;
  date: string;
  subject: string;
  bodyText: string;
};

export type ReplyContext = {
  targetMessage: NormalizedEmail;
  contact: string;
  recentMessages: ReplyContextTurn[];
  condensedSummary?: string;
};

export type ContextualReplyJson = {
  draftReply: string;
  tone: string;
  reasoningSummary: string;
  needsHumanReview: boolean;
};

export type BotIntent =
  | { type: "read_recent"; limit: number; unreadOnly?: boolean }
  | { type: "read_from_sender"; contact: string; limit: number }
  | { type: "show_thread"; contactOrQuery: string }
  | { type: "search_mail"; query: string; limit: number }
  | { type: "reply_last_with_context" }
  | { type: "reply_from_sender_with_context"; contact: string }
  | { type: "important_today" };

export type ClassificationCategory =
  | "invoice"
  | "legal"
  | "hr"
  | "interview"
  | "personal"
  | "newsletter"
  | "system"
  | "unknown";

export type ClassificationSource = "heuristic" | "llm" | "hybrid";

export type ClassificationResult = {
  important: boolean;
  needsReply: boolean;
  category: ClassificationCategory;
  summary: string;
  reason: string;
  confidence?: number;
  draftReply?: string;
  source: ClassificationSource;
};

export type DraftReplyResult = {
  draftReply: string;
  source: ClassificationSource;
};

export type TelegramAction = "reply" | "ignore" | "archive" | "read" | "refresh";

export type TelegramActionPayload = {
  action: TelegramAction;
  messageId: string;
};

export type HealthStatus = {
  watcherRunning: boolean;
  notifyMode: string;
  llmEnabled: boolean;
  lastPollAt?: string;
  lastSuccessfulPollAt?: string;
  lastPollError?: string;
  gmailPollIntervalSec: number;
};

export type ImportantEmailSnapshot = {
  messageId: string;
  threadId: string;
  from: string;
  subject: string;
  internalDate: number;
  receivedAtIso: string;
  classification: ClassificationResult;
};

export type AppState = {
  version: number;
  processedMessageIds: string[];
  lastPollAt?: string;
  lastSuccessfulPollAt?: string;
  lastPollError?: string;
  lastImportantEmail?: ImportantEmailSnapshot;
  recentImportantEmails: ImportantEmailSnapshot[];
  /** Next Telegram getUpdates offset (last update_id + 1). */
  telegramUpdateOffset?: number;
};

export type LlmClassificationJson = {
  important: boolean;
  needsReply: boolean;
  category: string;
  summary: string;
  reason: string;
  confidence?: number;
  draftReply?: string;
};
