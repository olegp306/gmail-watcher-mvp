import fs from "node:fs";
import path from "node:path";
import type { AppState, ClassificationResult, ImportantEmailSnapshot } from "./types.js";
import type { Logger } from "./logger.js";

const STATE_PATH = path.resolve("data/state.json");
const STATE_VERSION = 2;

type LegacyState = {
  processedMessageIds?: string[];
};

function emptyState(_cap: number): AppState {
  return {
    version: STATE_VERSION,
    processedMessageIds: [],
    recentImportantEmails: [],
  };
}

export function loadState(logger: Logger, recentCap: number): AppState {
  if (!fs.existsSync(STATE_PATH)) {
    return emptyState(recentCap);
  }

  try {
    const raw = JSON.parse(fs.readFileSync(STATE_PATH, "utf-8")) as AppState & LegacyState;
    if (typeof raw.version === "number" && raw.version >= STATE_VERSION && Array.isArray(raw.processedMessageIds)) {
      return normalizeState(raw, recentCap);
    }

    const migrated: AppState = {
      version: STATE_VERSION,
      processedMessageIds: Array.isArray(raw.processedMessageIds) ? raw.processedMessageIds : [],
      recentImportantEmails: [],
      telegramUpdateOffset:
        typeof raw.telegramUpdateOffset === "number" ? raw.telegramUpdateOffset : undefined,
    };
    logger.info("Migrated state file to new schema", { fromVersion: raw.version ?? 1 });
    return normalizeState(migrated, recentCap);
  } catch (error) {
    logger.warn("Failed to read state; starting fresh", { error: String(error) });
    return emptyState(recentCap);
  }
}

function normalizeState(state: AppState, recentCap: number): AppState {
  const recent = Array.isArray(state.recentImportantEmails) ? state.recentImportantEmails : [];
  return {
    ...state,
    version: STATE_VERSION,
    processedMessageIds: state.processedMessageIds ?? [],
    recentImportantEmails: recent.slice(-recentCap),
    telegramUpdateOffset: state.telegramUpdateOffset,
  };
}

export function saveState(state: AppState, logger: Logger): void {
  try {
    fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
    fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
  } catch (error) {
    logger.error("Failed to persist state", { error: String(error) });
  }
}

export function hasProcessed(state: AppState, messageId: string): boolean {
  return state.processedMessageIds.includes(messageId);
}

export function markProcessed(state: AppState, messageId: string): void {
  state.processedMessageIds.push(messageId);
  if (state.processedMessageIds.length > 5000) {
    state.processedMessageIds = state.processedMessageIds.slice(-4000);
  }
}

export function unmarkProcessed(state: AppState, messageId: string): void {
  state.processedMessageIds = state.processedMessageIds.filter((id) => id !== messageId);
}

export function recordImportantEmail(
  state: AppState,
  snapshot: Omit<ImportantEmailSnapshot, "receivedAtIso"> & { classification: ClassificationResult },
  cap: number,
): void {
  const full: ImportantEmailSnapshot = {
    ...snapshot,
    receivedAtIso: new Date().toISOString(),
  };
  state.lastImportantEmail = full;
  state.recentImportantEmails.push(full);
  if (state.recentImportantEmails.length > cap) {
    state.recentImportantEmails = state.recentImportantEmails.slice(-cap);
  }
}

export function findSnapshotByMessageId(state: AppState, messageId: string): ImportantEmailSnapshot | undefined {
  return state.recentImportantEmails.find((e) => e.messageId === messageId);
}

export function updateSnapshotClassification(
  state: AppState,
  messageId: string,
  classification: ClassificationResult,
  logger: Logger,
): void {
  const idx = state.recentImportantEmails.findIndex((e) => e.messageId === messageId);
  if (idx >= 0) {
    state.recentImportantEmails[idx] = {
      ...state.recentImportantEmails[idx],
      classification,
      receivedAtIso: new Date().toISOString(),
    };
  }
  if (state.lastImportantEmail?.messageId === messageId) {
    state.lastImportantEmail = {
      ...state.lastImportantEmail,
      classification,
      receivedAtIso: new Date().toISOString(),
    };
  }
  if (idx < 0 && state.lastImportantEmail?.messageId !== messageId) {
    logger.debug("No snapshot to update for message", { messageId });
  }
}
