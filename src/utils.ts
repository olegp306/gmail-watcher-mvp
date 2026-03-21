export function parseCommaList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function resolvedTimeZone(explicit?: string): string {
  return explicit && explicit.trim() ? explicit.trim() : Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function calendarDayKeyInTz(ms: number, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

export function isSameCalendarDayInTz(aMs: number, bMs: number, tz: string): boolean {
  return calendarDayKeyInTz(aMs, tz) === calendarDayKeyInTz(bMs, tz);
}

export function isTodayInTz(internalDateMs: number, tz: string): boolean {
  return isSameCalendarDayInTz(internalDateMs, Date.now(), tz);
}

export function extractEmailsFromHeader(header: string | undefined): string[] {
  if (!header) return [];
  const re = /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/gi;
  const set = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(header)) !== null) {
    set.add(m[0].toLowerCase());
  }
  return [...set];
}

export function extractPrimaryEmail(header: string | undefined): string | null {
  const emails = extractEmailsFromHeader(header);
  return emails[0] ?? null;
}

export function truncateText(text: string, maxLen: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= maxLen) return t;
  return `${t.slice(0, maxLen)}…`;
}

export function encodeCallbackPayload(action: string, messageId: string): string {
  return `${action}:${messageId}`;
}

export function decodeCallbackPayload(data: string): { action: string; messageId: string } | null {
  const idx = data.indexOf(":");
  if (idx <= 0 || idx >= data.length - 1) return null;
  const action = data.slice(0, idx);
  const messageId = data.slice(idx + 1);
  if (!action || !messageId) return null;
  return { action, messageId };
}
