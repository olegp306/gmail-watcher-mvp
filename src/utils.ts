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
